'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const build = require('./build');

test('pairings.html is what src/ builds (edit src/, then npm run build)', () => {
  assert.ok(fs.readFileSync(__dirname + '/pairings.html', 'utf8').replace(/\r\n?/g, '\n') === build(), 'pairings.html is out of date or was edited directly');
});

test('tournaments.html is what src/ builds too', () => {
  assert.ok(fs.readFileSync(__dirname + '/tournaments.html', 'utf8').replace(/\r\n?/g, '\n') === build.tournaments(), 'tournaments.html is out of date or was edited directly');
});
