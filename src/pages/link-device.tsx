import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import styled from 'styled-components';
import QRCode from 'react-qr-code';
import { PrimaryButton, SecondaryButton } from '@/components/Buttons';

const RENAISSANCE_OPEN_URL = 'https://renaissance.app/open';

const DEFAULT_REDIRECT = 'drifter://colab-linked';
const ALLOWED_REDIRECT_PREFIXES = [
  'drifter://',
  ...(process.env.NEXT_PUBLIC_LINK_DEVICE_REDIRECTS || '')
    .split(',')
    .map((prefix) => prefix.trim())
    .filter(Boolean),
];
const POLL_INTERVAL_MS = 2000;

interface SessionUser {
  id: string;
  fid: string;
  username: string | null;
  displayName: string | null;
  pfpUrl: string | null;
}

type SignInMethod = 'renaissance' | 'farcaster';

type Step =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'signingIn'; method: SignInMethod; url: string }
  | { kind: 'confirm'; user: SessionUser }
  | { kind: 'linking'; user: SessionUser }
  | { kind: 'linked'; redirectTo: string }
  | { kind: 'error'; message: string };

const Page = styled.main`
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2rem 1rem;
  background: ${({ theme }) => theme.background};
`;

const Card = styled.section`
  width: 100%;
  max-width: 420px;
  background: ${({ theme }) => theme.surface};
  border: 1px solid ${({ theme }) => theme.border};
  border-radius: 16px;
  padding: 2rem;
  box-shadow: 0 8px 24px ${({ theme }) => theme.shadow};
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
`;

const Title = styled.h1`
  font-family: 'Space Grotesk', sans-serif;
  font-size: 1.5rem;
  margin: 0;
  color: ${({ theme }) => theme.text};
`;

const Body = styled.p`
  margin: 0;
  line-height: 1.5;
  color: ${({ theme }) => theme.textSecondary};
`;

const DeviceRow = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.75rem 1rem;
  border-radius: ${({ theme }) => theme.borderRadius};
  border: 1px solid ${({ theme }) => theme.border};
  background: ${({ theme }) => theme.background};
`;

const DeviceLabel = styled.span`
  font-weight: 600;
  color: ${({ theme }) => theme.text};
`;

const Fingerprint = styled.code`
  font-size: 0.8rem;
  color: ${({ theme }) => theme.textSecondary};
  word-break: break-all;
`;

const Account = styled.div`
  display: flex;
  align-items: center;
  gap: 0.75rem;
  color: ${({ theme }) => theme.text};
`;

const Avatar = styled.img`
  width: 40px;
  height: 40px;
  border-radius: 50%;
  object-fit: cover;
`;

const QrWrapper = styled.div`
  align-self: center;
  padding: 1rem;
  background: #ffffff;
  border-radius: ${({ theme }) => theme.borderRadius};
`;

const Actions = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
`;

const LinkButton = styled.a<{ $quiet?: boolean }>`
  display: block;
  text-align: center;
  padding: 0.85rem 1rem;
  border-radius: ${({ theme }) => theme.borderRadius};
  background: ${({ theme, $quiet }) => ($quiet ? 'transparent' : theme.accent)};
  color: ${({ theme, $quiet }) => ($quiet ? theme.text : '#ffffff')};
  border: ${({ theme, $quiet }) => ($quiet ? `1px solid ${theme.border}` : 'none')};
  font-weight: 600;
  text-decoration: none;
`;

const QuietButton = styled.button`
  background: none;
  border: none;
  padding: 0.5rem;
  color: ${({ theme }) => theme.textSecondary};
  font-size: 0.9rem;
  cursor: pointer;
  text-decoration: underline;
`;

const ErrorText = styled.p`
  margin: 0;
  color: #d93025;
`;

function isAllowedRedirect(uri: string): boolean {
  return ALLOWED_REDIRECT_PREFIXES.some((prefix) => uri.startsWith(prefix));
}

function withParams(uri: string, params: Record<string, string>): string {
  const query = new URLSearchParams(params).toString();
  return `${uri}${uri.includes('?') ? '&' : '?'}${query}`;
}

function formatFingerprint(publicKey: string): string {
  const hex = publicKey.replace(/^0x/, '').toLowerCase();
  return `${hex.slice(0, 8)}…${hex.slice(-8)}`;
}

function statusPath(method: SignInMethod): string {
  return method === 'renaissance' ? '/api/auth/renaissance/status' : '/api/auth/siwf/status';
}

function utf8ToHex(value: string): `0x${string}` {
  const hex = Array.from(new TextEncoder().encode(value))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  return `0x${hex}`;
}

/** When /link-device is open inside Renaissance, sign the same session message with the host wallet. */
async function tryInAppRenaissanceSign(token: string): Promise<boolean> {
  try {
    const { sdk } = await import('@farcaster/miniapp-sdk');
    const provider = await sdk.wallet.getEthereumProvider();
    if (!provider) return false;
    const accounts = (await provider.request({ method: 'eth_requestAccounts' })) as string[];
    const address = accounts?.[0];
    if (!address) return false;
    const message = `Authenticate session: ${token}`;
    const signature = (await provider.request({
      method: 'personal_sign',
      params: [utf8ToHex(message), address as `0x${string}`],
    })) as string;
    const response = await fetch('/api/auth/renaissance/complete', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, signature, publicAddress: address }),
    });
    const body = await response.json().catch(() => ({}));
    return response.ok && body.success === true;
  } catch {
    return false;
  }
}

function tokenFromRenaissanceUrl(url: string): string | null {
  try {
    return new URL(url).searchParams.get('token');
  } catch {
    const match = url.match(/[?&]token=([^&]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  }
}

export default function LinkDevicePage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: 'loading' });
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollGeneration = useRef(0);

  const params = useMemo(() => {
    const pk = typeof router.query.pk === 'string' ? router.query.pk : '';
    const label = typeof router.query.label === 'string' ? router.query.label.slice(0, 100) : 'New device';
    const requested = typeof router.query.redirect_uri === 'string' ? router.query.redirect_uri : DEFAULT_REDIRECT;
    return { pk, label, redirectUri: isAllowedRedirect(requested) ? requested : null };
  }, [router.query]);

  const validKey = /^(0x)?[0-9a-fA-F]{64}$/.test(params.pk);

  const loadSession = useCallback(async () => {
    const response = await fetch('/api/auth/session', { credentials: 'same-origin' });
    const body = await response.json();
    const user: SessionUser | null = body?.data?.user ?? null;
    setStep(user ? { kind: 'confirm', user } : { kind: 'signedOut' });
  }, []);

  useEffect(() => {
    if (!router.isReady) return;
    if (!validKey) {
      setStep({ kind: 'error', message: 'This link is missing a valid device key. Start again from your device.' });
      return;
    }
    if (!params.redirectUri) {
      setStep({ kind: 'error', message: 'This link has an unsupported return address.' });
      return;
    }
    loadSession().catch(() => setStep({ kind: 'error', message: 'Could not reach co.lab. Try again.' }));
  }, [router.isReady, validKey, params.redirectUri, loadSession]);

  useEffect(
    () => () => {
      if (pollTimer.current) clearTimeout(pollTimer.current);
    },
    []
  );

  const stopPolling = () => {
    pollGeneration.current += 1;
    if (pollTimer.current) {
      clearTimeout(pollTimer.current);
      pollTimer.current = null;
    }
  };

  const poll = useCallback(async (method: SignInMethod, generation: number) => {
    if (generation !== pollGeneration.current) return;
    try {
      const response = await fetch(statusPath(method), { method: 'POST', credentials: 'same-origin' });
      const body = await response.json().catch(() => ({}));
      if (generation !== pollGeneration.current) return;

      if (response.status >= 500) {
        pollTimer.current = setTimeout(() => poll(method, generation), POLL_INTERVAL_MS * 2);
        return;
      }
      if (!response.ok || !body.success) {
        setStep({ kind: 'error', message: body.error || 'Sign-in failed. Try again.' });
        return;
      }
      if (body.data?.state === 'completed' && body.data.user) {
        setStep({ kind: 'confirm', user: body.data.user });
        return;
      }
      pollTimer.current = setTimeout(() => poll(method, generation), POLL_INTERVAL_MS);
    } catch {
      if (generation !== pollGeneration.current) return;
      pollTimer.current = setTimeout(() => poll(method, generation), POLL_INTERVAL_MS * 2);
    }
  }, []);

  const beginPolling = (method: SignInMethod) => {
    stopPolling();
    const generation = pollGeneration.current;
    pollTimer.current = setTimeout(() => poll(method, generation), POLL_INTERVAL_MS);
  };

  const startSignIn = async (method: SignInMethod) => {
    const path = method === 'renaissance' ? '/api/auth/renaissance/start' : '/api/auth/siwf/start';
    const startError =
      method === 'renaissance' ? 'Could not start Renaissance sign-in.' : 'Could not start Farcaster sign-in.';
    try {
      const response = await fetch(path, { method: 'POST', credentials: 'same-origin' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.success) {
        setStep({ kind: 'error', message: body.error || startError });
        return;
      }
      setStep({ kind: 'signingIn', method, url: body.data.url });
      if (method === 'renaissance') {
        const token = tokenFromRenaissanceUrl(body.data.url);
        if (token) {
          void tryInAppRenaissanceSign(token);
        }
      }
      beginPolling(method);
    } catch {
      setStep({ kind: 'error', message: 'Could not reach co.lab. Try again.' });
    }
  };

  const approve = async (user: SessionUser) => {
    if (!params.redirectUri) return;
    setStep({ kind: 'linking', user });
    try {
      const response = await fetch('/api/auth/pki/register-key', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publicKey: params.pk, label: params.label }),
      });
      const body = await response.json();
      if (!response.ok || !body.success) {
        setStep({ kind: 'error', message: body.error || 'Could not link this device.' });
        return;
      }
      const redirectTo = withParams(params.redirectUri, { status: 'linked', keyId: body.data.id });
      setStep({ kind: 'linked', redirectTo });
      window.location.href = redirectTo;
    } catch {
      setStep({ kind: 'error', message: 'Could not reach co.lab. Try again.' });
    }
  };

  const cancel = () => {
    stopPolling();
    if (params.redirectUri) {
      window.location.href = withParams(params.redirectUri, { status: 'cancelled' });
    }
  };

  const switchAccount = async () => {
    stopPolling();
    await fetch('/api/auth/session', { method: 'DELETE', credentials: 'same-origin' });
    setStep({ kind: 'signedOut' });
  };

  return (
    <Page>
      <Card>
        <Title>Link a device</Title>

        {validKey && (
          <DeviceRow>
            <DeviceLabel>{params.label}</DeviceLabel>
            <Fingerprint>Key {formatFingerprint(params.pk)}</Fingerprint>
          </DeviceRow>
        )}

        {step.kind === 'loading' && <Body>Checking your co.lab sign-in…</Body>}

        {step.kind === 'signedOut' && (
          <>
            <Body>
              Sign in with the Renaissance app to let this device access your co.lab collaborations.
            </Body>
            <Actions>
              <PrimaryButton onClick={() => startSignIn('renaissance')}>Sign in with Renaissance</PrimaryButton>
              <QuietButton type="button" onClick={() => startSignIn('farcaster')}>
                Sign in with Farcaster instead
              </QuietButton>
              <SecondaryButton onClick={cancel}>Cancel</SecondaryButton>
            </Actions>
          </>
        )}

        {step.kind === 'signingIn' && step.method === 'renaissance' && (
          <>
            <Body>
              Approve the sign-in in Renaissance. On this phone, tap Open Renaissance. On another device, scan
              this code.
            </Body>
            <QrWrapper>
              <QRCode value={step.url} size={180} />
            </QrWrapper>
            <Actions>
              <LinkButton href={step.url}>Open Renaissance</LinkButton>
              <LinkButton href={RENAISSANCE_OPEN_URL} $quiet>
                Get the Renaissance app
              </LinkButton>
              <QuietButton type="button" onClick={() => startSignIn('farcaster')}>
                Sign in with Farcaster instead
              </QuietButton>
              <SecondaryButton onClick={cancel}>Cancel</SecondaryButton>
            </Actions>
          </>
        )}

        {step.kind === 'signingIn' && step.method === 'farcaster' && (
          <>
            <Body>Approve the sign-in in Farcaster. On another device, scan this code.</Body>
            <QrWrapper>
              <QRCode value={step.url} size={180} />
            </QrWrapper>
            <Actions>
              <LinkButton href={step.url}>Open Farcaster</LinkButton>
              <QuietButton type="button" onClick={() => startSignIn('renaissance')}>
                Sign in with Renaissance instead
              </QuietButton>
              <SecondaryButton onClick={cancel}>Cancel</SecondaryButton>
            </Actions>
          </>
        )}

        {(step.kind === 'confirm' || step.kind === 'linking') && (
          <>
            <Account>
              {step.user.pfpUrl && <Avatar src={step.user.pfpUrl} alt="" />}
              <span>
                Signed in as <strong>@{step.user.username || step.user.fid}</strong>
              </span>
            </Account>
            <Body>
              This device will be able to read and update your collaborations and share them with people you
              choose. You can revoke it any time in Settings.
            </Body>
            <Actions>
              <PrimaryButton onClick={() => approve(step.user)} disabled={step.kind === 'linking'}>
                {step.kind === 'linking' ? 'Linking…' : 'Link device'}
              </PrimaryButton>
              <SecondaryButton onClick={cancel} disabled={step.kind === 'linking'}>
                Cancel
              </SecondaryButton>
              <SecondaryButton onClick={switchAccount} disabled={step.kind === 'linking'}>
                Use a different account
              </SecondaryButton>
            </Actions>
          </>
        )}

        {step.kind === 'linked' && (
          <>
            <Body>Device linked. Returning you to the app…</Body>
            <LinkButton href={step.redirectTo}>Return to the app</LinkButton>
          </>
        )}

        {step.kind === 'error' && (
          <>
            <ErrorText role="alert">{step.message}</ErrorText>
            <Actions>
              <PrimaryButton onClick={() => startSignIn('renaissance')}>Sign in with Renaissance</PrimaryButton>
              <QuietButton type="button" onClick={() => startSignIn('farcaster')}>
                Sign in with Farcaster instead
              </QuietButton>
              <SecondaryButton onClick={cancel}>Cancel</SecondaryButton>
            </Actions>
          </>
        )}
      </Card>
    </Page>
  );
}
