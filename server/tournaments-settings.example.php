<?php
// Copy this file to "tournaments-settings.php" and fill it in.
// Keep that copy ONE FOLDER ABOVE the web folder (beside "httpdocs", not in it), so that no browser can ever ask for it.
// It holds passwords: never put it on GitHub, in a chat or in a forum post.
return [
    // The address of the site as visitors see it (with or without www.), without a slash at the end
    'site' => 'https://www.pokemonperfect.com',

    // A database of its own, and a database user that can reach only that one. Not the forum's database.
    'database' => 'mysql:host=localhost;port=3306;dbname=pp_tournaments;charset=utf8mb4',
    'database_user' => 'pp_tournaments',
    'database_password' => '',

    // The forum's address, without a slash at the end, and the client made there under Setup > OAuth2 clients
    'forum' => 'https://www.pokemonperfect.com/forums',
    'client_id' => '',
    'client_secret' => '',

    // Who may publish: forum user ids (the number in the address of a profile) => a name for your own use
    'hosts' => [
        // 1 => 'Lutra',
    ],

    // Where the nightly backups go: a folder that no browser can ask for. Without this line, "tournaments-backups" beside the settings file.
    // 'backups' => 'C:\\PokemonPerfect\\tournaments-backups',

    // Only if the forum's addresses are different from XenForo's usual ones
    // 'authorize_url' => 'https://www.pokemonperfect.com/forums/index.php?oauth2/authorize',
    // 'token_url' => 'https://www.pokemonperfect.com/forums/index.php?api/oauth2/token',
    // 'user_url' => 'https://www.pokemonperfect.com/forums/index.php?api/me',
    // 'ca_file' => 'C:\\path\\to\\cacert.pem',
];
