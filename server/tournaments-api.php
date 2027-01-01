<?php
declare(strict_types=1);
// The tournament list of Pokémon Perfect Pairings: one file, for PHP 8.1 or newer with MySQL 5.7 or newer.
// Everyone can read the list. Only the forum accounts named in the settings file can change it, after connecting through the forum.
// This file never sees a forum password, and it touches no file or table of the forum.

const PP_SESSION_DAYS = 30;
const PP_LOGIN_SECONDS = 600;
const PP_MAX_BODY = 3_000_000;
const PP_STATES = ['announced', 'listed', 'drawn', 'playing', 'finished'];

final class Refused extends Exception
{
    public function __construct(public int $status, string $message, public array $more = []) { parent::__construct($message); }
}

// ---------- settings and database ----------

function settings(): array
{
    static $done = null;
    if ($done !== null) return $done;
    $file = getenv('PP_TOURNAMENTS_SETTINGS') ?: dirname(__DIR__) . DIRECTORY_SEPARATOR . 'tournaments-settings.php';
    if (!@is_file($file)) throw new RuntimeException("The settings file was not found at $file");
    $settings = require $file;
    foreach (['site', 'database', 'forum', 'client_id'] as $key) {
        if (!is_array($settings) || !is_string($settings[$key] ?? null) || $settings[$key] === '') throw new RuntimeException("'$key' is missing in the settings file");
    }
    $settings['site'] = rtrim($settings['site'], '/');
    $settings['forum'] = rtrim($settings['forum'], '/');
    $local = (bool) preg_match('~^http://(127\.0\.0\.1|localhost)(:\d+)?$~', $settings['site']);
    if (!$local && !str_starts_with($settings['site'], 'https://')) throw new RuntimeException("'site' in the settings file has to start with https://");
    $settings += [
        'database_user' => null, 'database_password' => null, 'client_secret' => '', 'hosts' => [],
        'authorize_url' => $settings['forum'] . '/oauth2/authorize',
        'token_url' => $settings['forum'] . '/api/oauth2/token',
        'user_url' => $settings['forum'] . '/api/me',
        'ca_file' => '',
    ];
    foreach (['token_url', 'user_url'] as $key) {
        if (!$local && !str_starts_with($settings[$key], 'https://')) throw new RuntimeException("'$key' in the settings file has to start with https://");
    }
    $settings['secure'] = !$local;
    return $done = $settings;
}

function db(): PDO
{
    static $db = null;
    if ($db) return $db;
    $s = settings();
    $db = new PDO($s['database'], $s['database_user'], $s['database_password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false, PDO::ATTR_STRINGIFY_FETCHES => false,
    ]);
    // Strict, so that text that does not fit is an error and is never cut off without anyone knowing
    $db->exec("SET SESSION sql_mode = 'STRICT_ALL_TABLES,NO_ENGINE_SUBSTITUTION'");
    return $db;
}

function query(string $sql, array $values = []): PDOStatement
{
    $q = db()->prepare($sql);
    $q->execute($values);
    return $q;
}

function makeTables(): void
{
    $end = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin';
    // archived: 1 or 0 if a host chose it, NULL to follow the results
    db()->exec("CREATE TABLE IF NOT EXISTS pp_tournaments (id CHAR(16) NOT NULL PRIMARY KEY, owner INT UNSIGNED NOT NULL, community VARCHAR(200) NOT NULL, title VARCHAR(200) NOT NULL,
        archived TINYINT NULL, created INT UNSIGNED NOT NULL, updated INT UNSIGNED NOT NULL, KEY recent (updated)) $end");
    // summary: what everyone may read. draw: the host's own copy of the saved draw, which only its owner gets back.
    db()->exec("CREATE TABLE IF NOT EXISTS pp_draws (id CHAR(16) NOT NULL PRIMARY KEY, tournament CHAR(16) NOT NULL, owner INT UNSIGNED NOT NULL, version INT UNSIGNED NOT NULL, state VARCHAR(10) NOT NULL,
        draw_time INT UNSIGNED NOT NULL, final TINYINT NOT NULL, summary MEDIUMTEXT NOT NULL, picture MEDIUMTEXT NOT NULL, draw MEDIUMTEXT NOT NULL,
        created INT UNSIGNED NOT NULL, updated INT UNSIGNED NOT NULL, KEY of_tournament (tournament), KEY of_owner (owner)) $end");
    // One line for every publication. Lines are only ever added.
    db()->exec("CREATE TABLE IF NOT EXISTS pp_log (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, draw CHAR(16) NOT NULL, at INT UNSIGNED NOT NULL, user INT UNSIGNED NOT NULL, what VARCHAR(10) NOT NULL,
        format_hash CHAR(64) NOT NULL, policy_hash CHAR(64) NOT NULL, content_hash CHAR(64) NOT NULL, KEY of_draw (draw)) $end");
    db()->exec("CREATE TABLE IF NOT EXISTS pp_sessions (token_hash CHAR(64) NOT NULL PRIMARY KEY, user INT UNSIGNED NOT NULL, name VARCHAR(200) NOT NULL, expires INT UNSIGNED NOT NULL) $end");
    db()->exec("CREATE TABLE IF NOT EXISTS pp_logins (token_hash CHAR(64) NOT NULL PRIMARY KEY, state CHAR(64) NOT NULL, verifier CHAR(64) NOT NULL, expires INT UNSIGNED NOT NULL) $end");
}

// ---------- who is asking ----------

function cookieName(string $what): string { return (settings()['secure'] ? '__Host-' : '') . "pp-$what"; }

function putCookie(string $what, string $value, int $seconds): void
{
    setcookie(cookieName($what), $value, ['expires' => $seconds > 0 ? time() + $seconds : 1, 'path' => '/', 'secure' => settings()['secure'], 'httponly' => true, 'samesite' => 'Lax']);
}

function readCookie(string $what): string
{
    $value = $_COOKIE[cookieName($what)] ?? '';
    return is_string($value) && preg_match('/^[0-9a-f]{64}$/', $value) ? $value : '';
}

// The connected host, or null. Whoever is taken off the list in the settings file is out at once.
function host(): ?array
{
    $token = readCookie('session');
    if ($token === '') return null;
    $row = query('SELECT user, name FROM pp_sessions WHERE token_hash = ? AND expires > ?', [hash('sha256', $token), time()])->fetch();
    if (!$row || !isset(settings()['hosts'][(int) $row['user']])) return null;
    return ['id' => (int) $row['user'], 'name' => $row['name'], 'token' => hash_hmac('sha256', 'changes', $token)];
}

// A change has to come from this site's own pages, sent by a connected host
function hostForChange(): array
{
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') throw new Refused(405, 'This has to be sent with POST.');
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '' && strtolower($origin) !== strtolower(siteOrigin())) throw new Refused(403, 'This was sent from another site.');
    $host = host() ?? throw new Refused(401, 'You are not connected. Connect your forum account first.');
    if (!hash_equals($host['token'], (string) ($_SERVER['HTTP_X_PP_TOKEN'] ?? ''))) throw new Refused(403, 'This page is out of date. Reload it and try again.');
    return $host;
}

function siteOrigin(): string
{
    preg_match('~^https?://[^/]+~i', settings()['site'], $m);
    return $m[0];
}

// ---------- connecting through the forum (OAuth2, with a code challenge) ----------

function ownAddress(): string { return settings()['site'] . '/tournaments-api.php'; }

function base64url(string $bytes): string { return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '='); }

function startLogin(): never
{
    $s = settings();
    // The forum sends everyone back to the address in the settings, and a cookie of another address (with or without www.) would be missing there
    if (strtolower($_SERVER['HTTP_HOST'] ?? '') !== strtolower(preg_replace('~^https?://~i', '', siteOrigin()))) page('Open the page at its own address', 'Connecting works only at ' . $s['site'] . '. Open the pairings page there and press Connect again.');
    query('DELETE FROM pp_logins WHERE expires <= ?', [time()]);
    [$cookie, $state, $verifier] = [bin2hex(random_bytes(32)), bin2hex(random_bytes(32)), bin2hex(random_bytes(32))];
    query('INSERT INTO pp_logins (token_hash, state, verifier, expires) VALUES (?, ?, ?, ?)', [hash('sha256', $cookie), $state, $verifier, time() + PP_LOGIN_SECONDS]);
    putCookie('login', $cookie, PP_LOGIN_SECONDS);
    $ask = http_build_query(['response_type' => 'code', 'client_id' => $s['client_id'], 'redirect_uri' => ownAddress(), 'scope' => 'user:read', 'state' => $state,
        'code_challenge' => base64url(hash('sha256', $verifier, true)), 'code_challenge_method' => 'S256'], '', '&', PHP_QUERY_RFC3986);
    header('Cache-Control: no-store');
    header('Location: ' . $s['authorize_url'] . (str_contains($s['authorize_url'], '?') ? '&' : '?') . $ask, true, 302);
    exit;
}

// Sends a request from this server to the forum. Redirects are not followed, so the secret cannot end up elsewhere.
function askForum(string $url, ?array $post, array $headers = []): array
{
    [$status, $data] = forumAnswer($url, $post, $headers);
    // Never the answer itself: it could hold a token
    if ($status !== 200 || !$data) throw new RuntimeException("The forum answered with status $status" . ($data ? '' : ' and no JSON') . (is_string($data['error'] ?? null) ? ': ' . substr($data['error'], 0, 100) : '') . (is_string($data['errors'][0]['code'] ?? null) ? ': ' . substr($data['errors'][0]['code'], 0, 100) : ''));
    return $data;
}

function forumAnswer(string $url, ?array $post, array $headers): array
{
    $s = settings();
    $c = curl_init($url);
    curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_TIMEOUT => 20,
        CURLOPT_PROTOCOLS => $s['secure'] ? CURLPROTO_HTTPS : CURLPROTO_HTTP | CURLPROTO_HTTPS, CURLOPT_HTTPHEADER => ['Accept: application/json', ...$headers], CURLOPT_USERAGENT => 'Pokemon Perfect Pairings']);
    if ($s['ca_file'] !== '') curl_setopt($c, CURLOPT_CAINFO, $s['ca_file']);
    if ($post !== null) curl_setopt_array($c, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => http_build_query($post)]);
    $body = curl_exec($c);
    $status = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE);
    if ($body === false) throw new RuntimeException('The forum could not be reached: ' . curl_error($c));
    $data = json_decode($body, true);
    return [$status, is_array($data) ? $data : []];
}

function finishLogin(): never
{
    $cookie = readCookie('login');
    $login = $cookie === '' ? false : query('SELECT state, verifier FROM pp_logins WHERE token_hash = ? AND expires > ?', [hash('sha256', $cookie), time()])->fetch();
    if ($cookie !== '') query('DELETE FROM pp_logins WHERE token_hash = ?', [hash('sha256', $cookie)]);   // it works once
    putCookie('login', '', 0);
    if (!$login || !is_string($_GET['state'] ?? null) || !hash_equals($login['state'], $_GET['state'])) page('Not connected', 'This connection was not started here, or it took longer than 10 minutes. Close this window and press Connect again.');
    if (!is_string($_GET['code'] ?? null)) page('Not connected', 'The forum did not connect your account. Close this window and press Connect to try again.');
    $s = settings();
    try {
        $token = askForum($s['token_url'], array_filter(['grant_type' => 'authorization_code', 'code' => $_GET['code'], 'redirect_uri' => ownAddress(), 'client_id' => $s['client_id'], 'client_secret' => $s['client_secret'], 'code_verifier' => $login['verifier']], fn($v) => $v !== ''));
        if (!is_string($token['access_token'] ?? null)) throw new RuntimeException('The forum sent no access token');
        $answer = askForum($s['user_url'], null, ['Authorization: Bearer ' . $token['access_token']]);
    } catch (RuntimeException $e) {
        error_log('Tournament list, connecting: ' . $e->getMessage());
        page('Not connected', 'The forum did not confirm your account. Close this window and try again. The reason is in the PHP error log of the server.');
    }
    $user = is_array($answer['me'] ?? null) ? $answer['me'] : $answer;
    $id = $user['user_id'] ?? null;
    if (!is_int($id) || $id < 1) { error_log('Tournament list, connecting: the forum sent no user id'); page('Not connected', 'The forum did not say which account this is.'); }
    if (!isset($s['hosts'][$id])) page('This account cannot publish', "Your forum account (user id $id) is not on the list of hosts. The site owner can add it to the settings file.");
    // The forum's token is not kept: it was only needed to learn who this is
    query('DELETE FROM pp_sessions WHERE expires <= ?', [time()]);
    $session = bin2hex(random_bytes(32));
    query('INSERT INTO pp_sessions (token_hash, user, name, expires) VALUES (?, ?, ?, ?)', [hash('sha256', $session), $id, mb_substr(is_string($user['username'] ?? null) ? $user['username'] : "User $id", 0, 200), time() + PP_SESSION_DAYS * 86400]);
    putCookie('session', $session, PP_SESSION_DAYS * 86400);
    page('Connected', 'You can close this window and go back to your draw.', true);
}

// ---------- what a published draw may hold ----------

function text(mixed $value, int $max, string $name): string
{
    if (!is_string($value) || !mb_check_encoding($value, 'UTF-8') || mb_strlen($value) > $max) throw new Refused(422, "'$name' is missing, too long or not text.");
    return $value;
}

function matching(mixed $value, string $pattern, string $name): string
{
    if (!is_string($value) || !preg_match($pattern, $value)) throw new Refused(422, "'$name' is not valid.");
    return $value;
}

// Only the fields that are known here get through, so nothing private can become public by accident
function cleanSummary(mixed $s): array
{
    if (!is_array($s)) throw new Refused(422, 'The draw has no summary.');
    $posts = [];
    foreach (['announcement', 'list', 'pairings', 'results'] as $which) {
        if (isset($s['posts'][$which])) $posts[$which] = text($s['posts'][$which], 400_000, $which);
    }
    $link = text($s['verify'] ?? '', 400_000, 'verify');
    if ($link !== '' && !preg_match('/^[A-Za-z0-9_-]+$/D', $link)) throw new Refused(422, "'verify' is not valid.");
    $names = $s['names'] ?? [];
    if (!is_array($names) || !array_is_list($names) || count($names) > 2000) throw new Refused(422, "'names' is not valid.");
    $players = $s['players'] ?? 0;
    if (!is_int($players) || $players < 0 || $players > 100_000) throw new Refused(422, "'players' is not valid.");
    return ['community' => trim(text($s['community'] ?? '', 200, 'community')), 'tournament' => trim(text($s['tournament'] ?? '', 200, 'tournament')), 'round' => trim(text($s['round'] ?? '', 200, 'round')),
        'title' => trim(text($s['title'] ?? '', 200, 'title')), 'host' => trim(text($s['host'] ?? '', 200, 'host')), 'about' => text($s['about'] ?? '', 500, 'about'), 'status' => text($s['status'] ?? '', 500, 'status'),
        'winner' => text($s['winner'] ?? '', 500, 'winner'), 'players' => $players, 'teams' => ($s['teams'] ?? false) === true, 'names' => array_map(fn($n) => text($n, 500, 'names'), $names),
        'format_hash' => matching($s['format_hash'] ?? '', '/^([0-9a-f]{64})?$/D', 'format_hash'), 'policy_hash' => matching($s['policy_hash'] ?? '', '/^([0-9a-f]{64})?$/D', 'policy_hash'),
        'verify' => $link, 'posts' => (object) $posts];
}

// Pictures are only ever shown as images, and sent with a policy that allows no scripts at all. This refuses other elements anyway.
function cleanPicture(mixed $svg): string
{
    $svg = text($svg ?? '', 1_500_000, 'picture');
    if ($svg !== '' && (!preg_match('/^<svg[\s>]/', $svg) || preg_match('/<\s*(script|foreignObject|iframe|image|a|use)\b|<!/i', $svg))) throw new Refused(422, 'The picture is not valid.');
    return $svg;
}

function asJson(mixed $value): string { return json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR); }

// ---------- changing the list ----------

// Does all of a change or nothing of it. Two changes at the same moment can block each other: MySQL then stops one, and that one is done again.
function changing(callable $change): array
{
    for ($try = 1; ; $try++) {
        db()->beginTransaction();
        try {
            $done = $change();
            db()->commit();
            return $done;
        } catch (Throwable $e) {
            if (db()->inTransaction()) db()->rollBack();
            // 1213: stopped by MySQL, 1062: the other one has just added the same draw or tournament
            if ($try === 6 || !$e instanceof PDOException || !in_array($e->errorInfo[1] ?? 0, [1213, 1062], true)) throw $e;
            usleep(random_int(5, 30) * 1000 * $try);
        }
    }
}

function publish(array $host, array $body): array
{
    $id = matching($body['id'] ?? null, '/^[0-9a-f]{16}$/D', 'id');
    $tournament = matching($body['tournament'] ?? null, '/^[0-9a-f]{16}$/D', 'tournament');
    $state = $body['state'] ?? null;
    if (!in_array($state, PP_STATES, true)) throw new Refused(422, "'state' is not valid.");
    $basis = $body['version'] ?? null;
    $drawTime = $body['draw_time'] ?? null;
    if (!is_int($basis) || $basis < 0) throw new Refused(422, "'version' is not valid.");
    if (!is_int($drawTime) || $drawTime < 0 || $drawTime > 4_294_967_295) throw new Refused(422, "'draw_time' is not valid.");
    $final = $state === 'finished' && ($body['final'] ?? false) === true ? 1 : 0;
    $summary = cleanSummary($body['summary'] ?? null);
    $picture = cleanPicture($body['picture'] ?? '');
    // Kept as the text it came as: reading and writing it here would change it, such as {} into []
    $draw = text($body['draw'] ?? null, 2_000_000, 'draw');
    if (!is_object(json_decode($draw, false, 64))) throw new Refused(422, "'draw' is not valid.");
    $summaryText = asJson($summary);
    $now = time();
    return changing(function () use ($host, $id, $tournament, $state, $basis, $drawTime, $final, $summary, $summaryText, $picture, $draw, $now): array {
        $old = query('SELECT owner, version, tournament FROM pp_draws WHERE id = ? FOR UPDATE', [$id])->fetch();
        if ($old && (int) $old['owner'] !== $host['id']) throw new Refused(403, 'This draw was published by another host.');
        if (($old ? (int) $old['version'] : 0) !== $basis) {
            throw new Refused(409, $old ? 'This draw was changed from another device since you last published it here.' : 'This draw is not on the list any more.', ['version' => $old ? (int) $old['version'] : 0]);
        }
        if (!$old && $summary['policy_hash'] !== '') {
            // The same draw, published from another device that gave it another number
            foreach (query('SELECT DISTINCT d.id, d.tournament, d.version, d.summary FROM pp_log l JOIN pp_draws d ON d.id = l.draw WHERE l.policy_hash = ? AND d.owner = ?', [$summary['policy_hash'], $host['id']])->fetchAll() as $row) {
                if (json_decode($row['summary'], true)['policy_hash'] === $summary['policy_hash']) throw new Refused(409, 'This draw is on the list already.', ['id' => $row['id'], 'tournament' => $row['tournament'], 'version' => (int) $row['version']]);
            }
        }
        if ($old) $tournament = $old['tournament'];
        $of = query('SELECT owner FROM pp_tournaments WHERE id = ? FOR UPDATE', [$tournament])->fetch();
        if ($of && (int) $of['owner'] !== $host['id']) throw new Refused(403, 'This tournament was published by another host.');
        if (!$of && $summary['tournament'] !== '') {
            // Another round of a tournament that is still going on, but was not set up from the one before
            foreach (query('SELECT id, community, title, archived FROM pp_tournaments WHERE owner = ? ORDER BY updated DESC, id', [$host['id']]) as $row) {
                if (sameText($row['title'], $summary['tournament']) && sameText($row['community'], $summary['community']) && !isArchived($row['archived'], query('SELECT final FROM pp_draws WHERE tournament = ? ORDER BY draw_time, created, id', [$row['id']])->fetchAll())
                    && query('SELECT id FROM pp_tournaments WHERE id = ? FOR UPDATE', [$row['id']])->fetch()) { $tournament = $row['id']; $of = $row; break; }   // and it was not taken off just now
            }
        }
        if (!$of) query('INSERT INTO pp_tournaments (id, owner, community, title, archived, created, updated) VALUES (?, ?, ?, ?, NULL, ?, ?)', [$tournament, $host['id'], $summary['community'], $summary['tournament'] ?: $summary['title'], $now, $now]);
        else query('UPDATE pp_tournaments SET community = ?, title = ?, updated = ? WHERE id = ?', [$summary['community'], $summary['tournament'] ?: $summary['title'], $now, $tournament]);
        if ($old) query('UPDATE pp_draws SET version = version + 1, state = ?, draw_time = ?, final = ?, summary = ?, picture = ?, draw = ?, updated = ? WHERE id = ?', [$state, $drawTime, $final, $summaryText, $picture, $draw, $now, $id]);
        else query('INSERT INTO pp_draws (id, tournament, owner, version, state, draw_time, final, summary, picture, draw, created, updated) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)', [$id, $tournament, $host['id'], $state, $drawTime, $final, $summaryText, $picture, $draw, $now, $now]);
        query('INSERT INTO pp_log (draw, at, user, what, format_hash, policy_hash, content_hash) VALUES (?, ?, ?, ?, ?, ?, ?)', [$id, $now, $host['id'], $state, $summary['format_hash'], $summary['policy_hash'], hash('sha256', $summaryText)]);
        return ['id' => $id, 'tournament' => $tournament, 'version' => $basis + 1, 'at' => $now];
    });
}

function sameText(string $a, string $b): bool { return mb_strtolower(trim($a)) === mb_strtolower(trim($b)); }

// A tournament goes to the archive by itself once its last stage has a winner, unless a host chose otherwise. $draws: in order
function isArchived(mixed $chosen, array $draws): bool
{
    return $chosen !== null ? (int) $chosen === 1 : $draws && (int) end($draws)['final'] === 1;
}

function ownRow(string $table, array $host, mixed $id, string $lock = ''): array
{
    $row = query("SELECT * FROM $table WHERE id = ?$lock", [matching($id, '/^[0-9a-f]{16}$/D', 'id')])->fetch() ?: throw new Refused(404, 'This is not on the list any more.');
    if ((int) $row['owner'] !== $host['id']) throw new Refused(403, 'This was published by another host.');
    return $row;
}

function archive(array $host, array $body): array
{
    $row = ownRow('pp_tournaments', $host, $body['id'] ?? null);
    if (!is_bool($body['archived'] ?? null)) throw new Refused(422, "'archived' is not valid.");
    query('UPDATE pp_tournaments SET archived = ?, updated = updated WHERE id = ?', [$body['archived'] ? 1 : 0, $row['id']]);
    return ['done' => true];
}

// Takes one draw off the list, and its tournament with the last one. The lines in the log stay.
function removeDraw(array $host, array $body): array
{
    return changing(function () use ($host, $body): array {
        $row = ownRow('pp_draws', $host, $body['id'] ?? null, ' FOR UPDATE');
        // Held until this is done, so that no other draw can come into the tournament between looking and deleting
        query('SELECT id FROM pp_tournaments WHERE id = ? FOR UPDATE', [$row['tournament']])->fetch();
        query('DELETE FROM pp_draws WHERE id = ?', [$row['id']]);
        query('INSERT INTO pp_log (draw, at, user, what, format_hash, policy_hash, content_hash) VALUES (?, ?, ?, ?, ?, ?, ?)', [$row['id'], time(), $host['id'], 'removed', '', '', '']);
        if (!query('SELECT id FROM pp_draws WHERE tournament = ? LIMIT 1 FOR UPDATE', [$row['tournament']])->fetch()) query('DELETE FROM pp_tournaments WHERE id = ?', [$row['tournament']]);
        return ['done' => true];
    });
}

// ---------- reading the list ----------

// When each stage of a draw was first published, and any earlier lists and formats that were replaced
function timeline(array $log, array $now): array
{
    $first = [];
    $lists = $formats = [];
    foreach ($log as $line) {
        $first[$line['what']] ??= (int) $line['at'];
        if ($line['policy_hash'] !== '') $lists[$line['policy_hash']] ??= (int) $line['at'];
        if ($line['format_hash'] !== '') $formats[$line['format_hash']] ??= (int) $line['at'];
    }
    $others = fn(array $all, string $kept) => array_map(fn($hash, $at) => ['hash' => (string) $hash, 'at' => $at], array_keys(array_diff_key($all, [$kept => 0])), array_values(array_diff_key($all, [$kept => 0])));
    return ['format_at' => $formats[$now['format_hash']] ?? null, 'list_at' => $lists[$now['policy_hash']] ?? null, 'first' => (object) $first,
        'other_lists' => $others($lists, $now['policy_hash']), 'other_formats' => $others($formats, $now['format_hash'])];
}

function publicDraw(array $row, array $log, bool $whole): array
{
    $summary = json_decode($row['summary'], true, 64, JSON_THROW_ON_ERROR);
    $out = ['id' => $row['id'], 'state' => $row['state'], 'draw_time' => (int) $row['draw_time'], 'created' => (int) $row['created'], 'updated' => (int) $row['updated'], 'version' => (int) $row['version'], 'picture' => (int) $row['has_picture'] === 1] + $summary + timeline($log, $summary);
    if (!$whole) unset($out['posts'], $out['verify'], $out['names']);
    return $out;
}

const PP_PUBLIC = "id, tournament, version, state, draw_time, final, summary, created, updated, CASE WHEN picture = '' THEN 0 ELSE 1 END AS has_picture";

function readList(?string $only = null): array
{
    $where = $only === null ? '' : ' WHERE id = ?';
    $tournaments = query("SELECT * FROM pp_tournaments$where ORDER BY updated DESC, id", $only === null ? [] : [$only])->fetchAll();
    if ($only !== null && !$tournaments) throw new Refused(404, 'This tournament is not on the list.');
    $draws = $log = [];
    foreach (query('SELECT ' . PP_PUBLIC . ' FROM pp_draws' . ($only === null ? '' : ' WHERE tournament = ?') . ' ORDER BY draw_time, created, id', $only === null ? [] : [$only]) as $row) $draws[$row['tournament']][] = $row;
    foreach (query('SELECT l.draw, l.at, l.what, l.format_hash, l.policy_hash FROM pp_log l JOIN pp_draws d ON d.id = l.draw' . ($only === null ? '' : ' WHERE d.tournament = ?') . ' ORDER BY l.id', $only === null ? [] : [$only]) as $line) $log[$line['draw']][] = $line;
    $mine = host()['id'] ?? null;
    return array_map(fn($t) => ['id' => $t['id'], 'community' => $t['community'], 'title' => $t['title'], 'created' => (int) $t['created'], 'updated' => (int) $t['updated'], 'archived' => isArchived($t['archived'], $draws[$t['id']] ?? []),
        'mine' => $mine === (int) $t['owner'], 'draws' => array_map(fn($d) => publicDraw($d, $log[$d['id']] ?? [], $only !== null), $draws[$t['id']] ?? [])], $tournaments);
}

function sendPicture(mixed $id): never
{
    $row = query('SELECT picture FROM pp_draws WHERE id = ?', [matching($id, '/^[0-9a-f]{16}$/D', 'id')])->fetch();
    if (!$row || $row['picture'] === '') throw new Refused(404, 'There is no picture.');
    commonHeaders();
    header('Content-Type: image/svg+xml; charset=utf-8');
    header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; font-src data:; sandbox");
    header('Cache-Control: no-cache');
    echo $row['picture'];
    exit;
}

// ---------- answers ----------

function commonHeaders(): void
{
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
    header('X-Frame-Options: DENY');
}

// Windows' web server puts its own error page in the place of an answer with an error status. So every answer goes out as 200, and "status" says how it went.
function answer(int $status, array $data): never
{
    commonHeaders();
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo asJson(['app' => 'pokemon-perfect-tournaments', 'status' => $status] + $data);
    exit;
}

function page(string $title, string $text, bool $close = false): never
{
    commonHeaders();
    $nonce = base64_encode(random_bytes(16));
    header("Content-Security-Policy: default-src 'none'; style-src 'nonce-$nonce'; script-src 'nonce-$nonce'");
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    $safe = fn(string $s) => htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    echo '<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>', $safe($title), "</title><style nonce=\"$nonce\">body{font:1rem/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.5rem;color:#0f172a;background:#f6f8fb}h1{font-size:1.5rem}</style><h1>", $safe($title), '</h1><p>', $safe($text), '</p>', $close ? "<script nonce=\"$nonce\">window.close()</script>" : '', '</html>';
    exit;
}

function main(): void
{
    $do = $_GET['do'] ?? '';
    // The forum sends the host back to the plain address, with a code or an error
    if ($do === '' && (isset($_GET['code']) || isset($_GET['error']))) finishLogin();
    if (in_array($do, ['publish', 'archive', 'remove', 'disconnect'], true)) {
        $host = hostForChange();
        if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > PP_MAX_BODY) throw new Refused(413, 'This draw is too large to publish.');
        $raw = (string) file_get_contents('php://input', false, null, 0, PP_MAX_BODY + 1);
        if (strlen($raw) > PP_MAX_BODY) throw new Refused(413, 'This draw is too large to publish.');
        $body = json_decode($raw, true, 64);
        if (!is_array($body)) throw new Refused(400, 'This could not be read.');
        if ($do === 'disconnect') { query('DELETE FROM pp_sessions WHERE token_hash = ?', [hash('sha256', readCookie('session'))]); putCookie('session', '', 0); answer(200, ['done' => true]); }
        answer(200, match ($do) { 'publish' => publish($host, $body), 'archive' => archive($host, $body), 'remove' => removeDraw($host, $body) });
    }
    if (!in_array($_SERVER['REQUEST_METHOD'], ['GET', 'HEAD'], true)) throw new Refused(405, 'This can only be read.');
    if ($do === 'login') startLogin();
    if ($do === 'list') answer(200, ['now' => time(), 'tournaments' => readList()]);
    if ($do === 'tournament') answer(200, ['now' => time(), 'tournament' => readList(matching($_GET['id'] ?? null, '/^[0-9a-f]{16}$/D', 'id'))[0]]);
    if ($do === 'picture') sendPicture($_GET['id'] ?? null);
    if ($do === 'me') { $host = host(); answer(200, ['host' => $host ? ['name' => $host['name'], 'token' => $host['token']] : null]); }
    if ($do === 'mine') {
        $host = host() ?? throw new Refused(401, 'You are not connected. Connect your forum account first.');
        answer(200, ['draws' => array_map(fn($r) => ['id' => $r['id'], 'tournament' => $r['tournament'], 'version' => (int) $r['version'], 'at' => (int) $r['updated'], 'draw' => $r['draw']], query('SELECT id, tournament, version, updated, draw FROM pp_draws WHERE owner = ? ORDER BY updated, id', [$host['id']])->fetchAll())]);
    }
    throw new Refused(404, 'There is nothing here.');
}

if (PHP_SAPI === 'cli') {
    // "php tournaments-api.php setup" makes the tables and says whether the settings work. It changes nothing that is there already.
    if (($argv[1] ?? '') !== 'setup') { echo "Use: php tournaments-api.php setup\n"; exit(1); }
    try {
        foreach (['curl', 'mbstring', 'pdo_mysql'] as $extension) if (!extension_loaded($extension)) throw new RuntimeException("The PHP extension $extension is not switched on");
        makeTables();
        $s = settings();
        echo "The database is ready.\n";
        // Without a login the forum's API answers with an error in JSON, which shows that it is there
        [$status, $data] = forumAnswer($s['user_url'], null, []);
        echo $data ? "The forum can be reached.\n" : "Check 'forum' in the settings: {$s['user_url']} answered with status $status, and not as the forum's API does.\n";
        if ($s['client_secret'] === '') echo "'client_secret' is empty. That is only right for a public client.\n";
        echo "Redirect address for the forum's OAuth2 client: ", ownAddress(), "\nHosts: ", $s['hosts'] ? implode(', ', array_map(fn($id, $name) => "$name (user id $id)", array_keys($s['hosts']), $s['hosts'])) : 'none yet, so nobody can publish', "\n";
    } catch (Throwable $e) { echo 'Not ready: ', $e->getMessage(), "\n"; exit(1); }
    exit;
}
ini_set('display_errors', '0');
try { main(); }
catch (Refused $e) { answer($e->status, ['error' => $e->getMessage()] + $e->more); }
catch (Throwable $e) { error_log('Tournament list: ' . $e->getMessage()); answer(500, ['error' => 'The tournament list has a problem. The reason is in the PHP error log of the server.']); }
