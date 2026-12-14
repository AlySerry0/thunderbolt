/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import acme from './keycloak/realms/acme.json'
import ops from './keycloak/realms/tbdemo-ops.json'

test('Keycloak and the outbound extension use the tested build pins', () => {
  const lock = parseEnv(readFileSync(`${import.meta.dir}/../../../e2e/keycloak/extension.lock`, 'utf8'))
  const lines = readFileSync(`${import.meta.dir}/keycloak/Dockerfile`, 'utf8').split('\n')
  for (const key of ['KEYCLOAK_IMAGE', 'MAVEN_IMAGE', 'EXTENSION_REPO', 'EXTENSION_COMMIT']) {
    expect(lines).toContain(`ARG ${key}=${lock[key]}`)
  }
})

for (const realm of [ops, acme]) {
  test(`${realm.realm} users have verified emails, complete profiles and account access`, () => {
    for (const user of realm.users) {
      expect(user.emailVerified).toBe(true)
      expect(user.email).toMatch(/^[^@]+@[^@]+$/)
      expect(user.firstName).toMatch(/\S/)
      expect(user.lastName).toMatch(/\S/)
      expect(user.realmRoles).toEqual([`default-roles-${realm.realm}`])
    }
  })

  test(`${realm.realm} reads client secrets and passwords from the environment`, () => {
    const placeholder = /^\$\{[A-Z_]+\}$/
    expect(realm.clients).toHaveLength(1)
    for (const client of realm.clients) {
      expect(client.secret).toMatch(placeholder)
      expect(client.webOrigins).toEqual(['${TBDEMO_APP_URL}'])
    }
    for (const user of realm.users) {
      expect(user.credentials).toHaveLength(1)
      for (const credential of user.credentials) expect(credential.value).toMatch(placeholder)
    }
  })
}

test('the two clients use their own SSO callbacks', () => {
  expect(ops.clients[0].redirectUris).toEqual(['${TBDEMO_API_URL}/v1/api/auth/sso/callback/sso'])
  expect(acme.clients[0].redirectUris).toEqual(['${TBDEMO_API_URL}/v1/api/auth/sso/callback/*'])
})

test('ACME starts with five members in the imported groups', () => {
  expect(acme.realm).toBe('acme')
  expect(acme.users).toHaveLength(5)
  expect(Object.fromEntries(acme.users.map((user) => [user.username, user.groups]))).toEqual({
    'maya.chen': ['/Engineering'],
    'diego.alvarez': ['/Engineering'],
    'aisha.okafor': ['/Engineering', '/Sales'],
    'priya.raman': ['/Legal'],
    'tom.becker': ['/Sales'],
  })
  const paths = acme.groups.map((group) => `/${group.name}`)
  for (const user of acme.users) {
    expect(user.email).toBe(`${user.username}@acme.example`)
    for (const group of user.groups) expect(paths).toContain(group)
  }
})

test('only ACME sends SCIM events', () => {
  expect(ops.realm).toBe('tbdemo-ops')
  expect(ops.users.map((user) => user.email)).toEqual(['ops@tbdemo.example'])
  expect(ops.eventsListeners).not.toContain('keycloak-scim-outbound')
  expect(acme.eventsListeners).toContain('keycloak-scim-outbound')
})
