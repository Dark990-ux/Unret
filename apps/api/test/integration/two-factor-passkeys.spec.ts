import { isoCBOR } from '@simplewebauthn/server/helpers';
import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'crypto';
import { authenticator } from 'otplib';
import { decrypt } from '../../src/common/crypto';
import { Api, newCustomer, startApi } from '../helpers';

/** Two-step sign-in (authenticator app + backup codes) and passkeys. */
let api: Api;
beforeAll(async () => { api = await startApi(); });
afterAll(() => api.close());

const ORIGIN = 'http://localhost:3000';
const RP_ID = 'localhost';
const b64u = (b: Buffer) => b.toString('base64url');
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest();

/** The code the app would show now (or for another 30-second step). */
const codeFor = (secret: string, stepOffset = 0) => authenticator.clone({ epoch: Date.now() + stepOffset * 30_000 }).generate(secret);

async function turnOn(c: { id: string; token: string }) {
  const setup = await api.ok('/auth/mfa/setup', { token: c.token, body: {} });
  expect(setup.qrDataUrl).toMatch(/^data:image\/png;base64,/);
  // Stored encrypted, never as the plain secret.
  const stored = (await api.prisma.user.findUniqueOrThrow({ where: { id: c.id } })).mfaSecret!;
  expect(stored).toMatch(/^v1:/);
  expect(decrypt(stored)).toBe(setup.secret);
  const on = await api.ok('/auth/mfa/enable', { token: c.token, body: { code: codeFor(setup.secret, -1) } });
  return { secret: setup.secret as string, recoveryCodes: on.recoveryCodes as string[] };
}

describe('two-step sign-in', () => {
  it('asks for a code after the password; a code works once; wrong codes count towards the lock', async () => {
    const c = await newCustomer(api, 'Two Step Customer');
    const { secret, recoveryCodes } = await turnOn(c);
    expect(recoveryCodes).toHaveLength(10);
    expect(recoveryCodes[0]).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    expect(await api.ok('/auth/mfa', { token: c.token })).toEqual({ enabled: true, recoveryCodesLeft: 10 });

    expect(await api.ok('/auth/login', { body: { identifier: c.email, password: c.password } })).toEqual({ mfaRequired: true });
    const wrong = await api.call('/auth/login', { body: { identifier: c.email, password: c.password, mfaCode: '000000' } });
    expect(wrong.status).toBe(401);
    expect(await api.prisma.auditLog.count({ where: { actorId: c.id, action: 'auth.login.failed' } })).toBe(1);

    const code = codeFor(secret);
    const r = await api.ok('/auth/login', { body: { identifier: c.email, password: c.password, mfaCode: code } });
    expect(r.accessToken).toBeTruthy();
    // The same code again (someone looking over the shoulder) is refused, and so is the one used to turn it on.
    expect((await api.call('/auth/login', { body: { identifier: c.email, password: c.password, mfaCode: code } })).status).toBe(401);
    expect((await api.call('/auth/login', { body: { identifier: c.email, password: c.password, mfaCode: codeFor(secret, -1) } })).status).toBe(401);
  });

  it('a backup code signs in once; new codes replace the old ones', async () => {
    const c = await newCustomer(api, 'Backup Code Customer');
    const { secret, recoveryCodes } = await turnOn(c);
    // Typed in lower case without the dash still works.
    const typed = recoveryCodes[3].toLowerCase().replace('-', ' ');
    expect((await api.ok('/auth/login', { body: { identifier: c.email, password: c.password, mfaCode: typed } })).accessToken).toBeTruthy();
    expect((await api.call('/auth/login', { body: { identifier: c.email, password: c.password, mfaCode: recoveryCodes[3] } })).status).toBe(401);
    expect((await api.ok('/auth/mfa', { token: c.token })).recoveryCodesLeft).toBe(9);

    expect((await api.call('/auth/mfa/recovery-codes', { token: c.token, body: { code: '123456' } })).status).toBe(400);
    const fresh = await api.ok('/auth/mfa/recovery-codes', { token: c.token, body: { code: codeFor(secret) } });
    expect(fresh.recoveryCodes).toHaveLength(10);
    expect((await api.call('/auth/login', { body: { identifier: c.email, password: c.password, mfaCode: recoveryCodes[0] } })).status).toBe(401);
    expect((await api.ok('/auth/login', { body: { identifier: c.email, password: c.password, mfaCode: fresh.recoveryCodes[0] } })).accessToken).toBeTruthy();
  });

  it('turning it off needs the password and a code', async () => {
    const c = await newCustomer(api, 'Turn Off Customer');
    const { recoveryCodes } = await turnOn(c);
    expect((await api.call('/auth/mfa/disable', { token: c.token, body: { password: 'wrong-password-1', code: recoveryCodes[0] } })).status).toBe(400);
    expect((await api.call('/auth/mfa/disable', { token: c.token, body: { password: c.password, code: '111111' } })).status).toBe(400);
    await api.ok('/auth/mfa/disable', { token: c.token, body: { password: c.password, code: recoveryCodes[1] } });
    expect(await api.ok('/auth/mfa', { token: c.token })).toEqual({ enabled: false, recoveryCodesLeft: 0 });
    expect(await api.prisma.mfaRecoveryCode.count({ where: { userId: c.id } })).toBe(0);
    expect((await api.ok('/auth/login', { body: { identifier: c.email, password: c.password } })).accessToken).toBeTruthy();
  });
});

/** A software passkey (like a phone's fingerprint reader), signing with ES256. */
class SoftPasskey {
  id = randomBytes(16);
  private keys = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  counter = 0;

  private cose() {
    const jwk = this.keys.publicKey.export({ format: 'jwk' }) as { x: string; y: string };
    return isoCBOR.encode(new Map<number, number | Uint8Array>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]));
  }
  private clientData(type: string, challenge: string, origin = ORIGIN) {
    return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  }

  create(challenge: string, opts: { origin?: string } = {}) {
    const flags = 0x01 | 0x04 | 0x40; // user present, user verified, credential data included
    const cred = Buffer.concat([Buffer.alloc(16), Buffer.from([this.id.length >> 8, this.id.length & 255]), this.id, Buffer.from(this.cose())]);
    const authData = Buffer.concat([sha(RP_ID), Buffer.from([flags]), Buffer.alloc(4), cred]);
    const attestationObject = Buffer.from(isoCBOR.encode(new Map<string, unknown>([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData]]) as any));
    return {
      id: b64u(this.id), rawId: b64u(this.id), type: 'public-key', clientExtensionResults: {},
      response: { clientDataJSON: b64u(this.clientData('webauthn.create', challenge, opts.origin)), attestationObject: b64u(attestationObject), transports: ['internal'] },
    };
  }

  get(challenge: string, opts: { key?: KeyObject; origin?: string; verified?: boolean } = {}) {
    this.counter += 1;
    const counter = Buffer.alloc(4); counter.writeUInt32BE(this.counter);
    const authData = Buffer.concat([sha(RP_ID), Buffer.from([opts.verified === false ? 0x01 : 0x05]), counter]);
    const clientDataJSON = this.clientData('webauthn.get', challenge, opts.origin);
    const signature = sign('sha256', Buffer.concat([authData, sha(clientDataJSON)]), opts.key ?? this.keys.privateKey);
    return {
      id: b64u(this.id), rawId: b64u(this.id), type: 'public-key', clientExtensionResults: {},
      response: { clientDataJSON: b64u(clientDataJSON), authenticatorData: b64u(authData), signature: b64u(signature) },
    };
  }
}

async function addPasskey(c: { token: string; password: string }, device: SoftPasskey, extra: Record<string, string> = {}) {
  const { ticket, options } = await api.ok('/auth/passkeys/options', { token: c.token, body: { password: c.password, ...extra } });
  expect(options.rp.id).toBe(RP_ID);
  expect(options.authenticatorSelection).toMatchObject({ residentKey: 'required', userVerification: 'required' });
  return api.ok('/auth/passkeys', { token: c.token, body: { ticket, response: device.create(options.challenge), name: 'My phone' } });
}
const passkeyLogin = async (device: SoftPasskey, opts?: Parameters<SoftPasskey['get']>[1]) => {
  const { ticket, options } = await api.ok('/auth/passkeys/login/options', { body: {} });
  return { ticket, res: await api.call('/auth/passkeys/login', { body: { ticket, response: device.get(options.challenge, opts) } }) };
};

describe('passkeys', () => {
  it('can be added with the password, then sign in without one (counted as two-step)', async () => {
    const c = await newCustomer(api, 'Passkey Customer');
    const device = new SoftPasskey();
    expect((await api.call('/auth/passkeys/options', { token: c.token, body: { password: 'wrong-password-1' } })).status).toBe(400);
    const saved = await addPasskey(c, device);
    expect(saved).toMatchObject({ name: 'My phone', deviceType: 'singleDevice' });
    expect(await api.ok('/auth/passkeys', { token: c.token })).toHaveLength(1);

    const { ticket, res } = await passkeyLogin(device);
    expect(res.status).toBe(200);
    const me = await api.ok('/auth/me', { token: res.data.accessToken });
    expect(me.id).toBe(c.id);
    const claims = JSON.parse(Buffer.from(res.data.accessToken.split('.')[1], 'base64url').toString());
    expect(claims.mfa).toBe(true);
    expect((await api.prisma.passkey.findFirstOrThrow({ where: { userId: c.id } })).lastUsedAt).not.toBeNull();

    // The same signed answer cannot be sent twice.
    const replay = await api.call('/auth/passkeys/login', { body: { ticket, response: device.get(JSON.parse(Buffer.from(ticket.split('.')[1], 'base64url').toString()).c) } });
    expect(replay.status).toBe(400);
  });

  it('refuses a wrong signature, another site, no fingerprint/face check, and unknown passkeys', async () => {
    const c = await newCustomer(api, 'Careful Customer');
    const device = new SoftPasskey();
    await addPasskey(c, device);
    expect((await passkeyLogin(device, { key: generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey })).res.status).toBe(401);
    expect((await passkeyLogin(device, { origin: 'https://unret-login.evil.example' })).res.status).toBe(401);
    expect((await passkeyLogin(device, { verified: false })).res.status).toBe(401);
    expect((await passkeyLogin(new SoftPasskey())).res.status).toBe(401);
    expect((await api.call('/auth/passkeys/login', { body: { ticket: 'made-up', response: device.get('abc') } })).status).toBe(400);
  });

  it('with two-step sign-in on, adding one also needs a code; rename and remove only your own', async () => {
    const c = await newCustomer(api, 'Strict Customer');
    const { secret } = await turnOn(c);
    const device = new SoftPasskey();
    expect((await api.call('/auth/passkeys/options', { token: c.token, body: { password: c.password } })).status).toBe(400);
    const saved = await addPasskey(c, device, { code: codeFor(secret) });

    const other = await newCustomer(api, 'Nosy Customer');
    expect((await api.call(`/auth/passkeys/${saved.id}`, { token: other.token, method: 'PATCH', body: { name: 'Mine now' } })).status).toBe(404);
    expect((await api.call(`/auth/passkeys/${saved.id}`, { token: other.token, method: 'DELETE' })).status).toBe(404);
    await api.ok(`/auth/passkeys/${saved.id}`, { token: c.token, method: 'PATCH', body: { name: 'Laptop' } });
    expect((await api.ok('/auth/passkeys', { token: c.token }))[0].name).toBe('Laptop');

    // The passkey replaces both the password and the app code.
    expect((await passkeyLogin(device)).res.status).toBe(200);
    await api.ok(`/auth/passkeys/${saved.id}`, { token: c.token, method: 'DELETE' });
    expect((await passkeyLogin(device)).res.status).toBe(401);
  });

  it('deleting the account removes passkeys and backup codes', async () => {
    const c = await newCustomer(api, 'Leaving Customer');
    await turnOn(c);
    // Turning on two-step adds a code to every passkey add; turn it off again to keep this short.
    await api.prisma.user.update({ where: { id: c.id }, data: { mfaEnabled: false } });
    await addPasskey(c, new SoftPasskey());
    await api.prisma.user.update({ where: { id: c.id }, data: { mfaEnabled: true } });
    await api.ok('/users/me', { token: c.token, method: 'DELETE', body: { password: c.password } });
    expect(await api.prisma.passkey.count({ where: { userId: c.id } })).toBe(0);
    expect(await api.prisma.mfaRecoveryCode.count({ where: { userId: c.id } })).toBe(0);
  });
});
