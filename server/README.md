# The tournament list

A public page with published tournaments (`tournaments.html`) and the small server behind it (`tournaments-api.php`).
The pairings page works the same without them: its Publish button only shows where the server is next to it.

Needs PHP 8.1 or newer with the extensions curl, mbstring and pdo_mysql, MySQL 5.7 or newer, https, and a XenForo 2.3 forum for connecting.

| File | Where it goes |
| --- | --- |
| `pairings.html`, `pairings-source.zip`, `tournaments.html` | the web folder of the site |
| `server/tournaments-api.php` | the same web folder, beside them |
| `server/tournaments-settings.example.php` | **one folder above** the web folder, renamed to `tournaments-settings.php` |

Keep these names. Nothing of the forum is changed: no file, no table, no add-on.

## Setting it up on Windows with Plesk

1. **Back up first.** Make a full backup of the site and its databases in Plesk (Backup Manager), and check that it finished.
2. **Make a database of its own.** In Plesk, under Databases, add a database such as `pp_tournaments` with a new user that can reach only that database. Never give it the forum's database user.
3. **Make a client at the forum.** In the forum's admin panel, under Setup > OAuth2 clients, add a client:
   - Client type: Confidential
   - Redirect URI: `https://www.pokemonperfect.com/tournaments-api.php` (your own address, exactly as step 5 prints it)
   - Scope: only `user:read`
4. **Copy the files** as in the table above, and fill in `tournaments-settings.php`: the site's address, the database, the client's id and secret, and your forum user id under `hosts`. Your user id is the number in the address of your profile. If the site has both an address with `www.` and one without, use the one that visitors end up at.
5. **Make the tables.** In PowerShell, in the web folder (the path is an example):

   ```
   cd C:\Inetpub\vhosts\pokemonperfect.com\httpdocs
   php tournaments-api.php setup
   ```

   It makes its six tables, asks the forum whether it can be reached, and prints the redirect address, the hosts, and a command for the nightly backup (see "Backups"). If something is wrong it says what. It can be run again at any time: it changes nothing that is there.
6. **Try it.** Open `tournaments.html`: it says that no tournaments have been published yet. Open `pairings.html`, then History > Connect your forum account. Publish a test draw, look at it on the list, and take it off again.

### Without Plesk, or where the web folder is in Dropbox

- **Backup:** copy the web folder, and export the databases with `mysqldump --single-transaction --routines --events --all-databases`. Keep the export private and outside the web folder.
- **Database:** in `mysql` as root, with a long password of your own:

  ```
  CREATE DATABASE pp_tournaments CHARACTER SET utf8mb4;
  CREATE USER 'pp_tournaments'@'localhost' IDENTIFIED BY 'a long password';
  GRANT ALL PRIVILEGES ON pp_tournaments.* TO 'pp_tournaments'@'localhost';
  ```

- **Settings:** if the folder above the web folder is synced or shared, keep the settings somewhere else, such as `C:\PokemonPerfect`, and put a `tournaments-settings.php` above the web folder that only says where they are:

  ```
  <?php return require 'C:\\PokemonPerfect\\tournaments-settings.php';
  ```

### A forum with `index.php?` in its addresses

Open `https://your-forum/api/me` and `https://your-forum/index.php?api/me`. The right one answers with "No API key was included in the request". If that is the second, use the three lines with `index.php?` in the settings file.

"could not find driver" means that `pdo_mysql` is not switched on: remove the semicolon before `extension=pdo_mysql` in `php.ini`, then run `iisreset`.

If connecting fails, the reason is in PHP's error log. "SSL certificate problem" means that PHP on Windows does not know where the certificates are: set `curl.cainfo` in `php.ini`, or `ca_file` in the settings, to a `cacert.pem` from https://curl.se/docs/caextract.html.

To undo all of it, delete the files, the database and the scheduled task for the backups, and the client at the forum.

## Backups

`php tournaments-api.php setup` ends with a command. Run it once, in a PowerShell that was opened as administrator: from then on Windows saves the whole list every night at 00:05. To make one at once: `php tournaments-api.php backup`.

- The files go to `tournaments-backups`, beside `tournaments-settings.php`, or to the folder under `'backups'` in the settings. It is never inside the web folder. If that folder is in Dropbox, there is a copy away from the server too. They hold what only the host can see, such as which players were marked as in touch, so do not share the folder. They hold no passwords.
- After each backup the earlier ones are deleted if everything in them is in the new one as well. A draw that has gone on since then counts as there.
- If a draw is gone, or lost its winner, its players or a post, the earlier file stays. The public draws page then says so to the host who published it, with a button to put it back. After "This was on purpose" the file goes after 30 days.
- Hosts can also export their own tournaments as a file, and import one, under Backups on the public draws page. Nothing newer on the list is replaced. The times of publishing in a file only count if this server wrote it and its `client_secret` and database password are still the same. Otherwise the draws count as published at the import.
- **If the database is lost:** make it again as above, run `setup`, then `php tournaments-api.php restore "C:\path\to\public-draws-....json"`. That keeps all times and all hosts.
- If "Put it back" says that the website could not read the backup, let it read that folder: `icacls "C:\path\to\tournaments-backups" /grant "*S-1-5-32-568:(OI)(CI)R" "*S-1-5-17:(OI)(CI)R"`. It never needs to write there.

## What it keeps, and who can see it

- **Everyone** can read what a host published: names, format, times, fingerprints, pairings, results and the picture.
- **Only the host who published it** can read the rest of the saved draw, such as which players were marked as in touch, on any device after connecting.
- **Passwords:** the page and this server never see one. The forum asks for it on its own page and only tells this server which account it is. The forum's token is thrown away after that.
- A connection lasts 30 days, or until Disconnect. Whoever is taken off `hosts` in the settings is out at once.
- `pp_log` has one line for every publication, with the time and the fingerprints. Lines are only added.

The times are from the server's own clock, so they are the word of whoever runs the site. They help to show when a list was posted. They do not replace a post on a forum or on Discord, which has a time from somebody else.

## Tests

`server.test.js` runs the real PHP with a real MySQL and a stand-in for the forum. `npm test` skips it unless a test database is given. **Its tables are deleted**, so never give it the real one.

```
PP_TEST_DATABASE="mysql:host=127.0.0.1;port=3306;dbname=pp_test;charset=utf8mb4" node --test server/server.test.js
```

`PP_TEST_DATABASE_USER` and `PP_TEST_DATABASE_PASSWORD` are `pp_test` and `test` if not given.
With the same setting, `node server/browser.check.js` goes through everything in a real browser: connecting, publishing from two devices, the archive, and checking a published draw.
