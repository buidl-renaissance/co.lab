import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import styled from 'styled-components';
import QRCode from 'react-qr-code';
import { PrimaryButton, SecondaryButton } from '@/components/Buttons';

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

type Step =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'signingIn'; url: string }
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

const LinkButton = styled.a`
  display: block;
  text-align: center;
  padding: 0.85rem 1rem;
  border-radius: ${({ theme }) => theme.borderRadius};
  background: ${({ theme }) => theme.accent};
  color: #ffffff;
  font-weight: 600;
  text-decoration: none;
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

export default function LinkDevicePage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: 'loading' });
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  useEffect(() => () => {
    if (pollTimer.current) clearTimeout(pollTimer.current);
  }, []);

  const poll = useCallback(async () => {
    try {
      const response = await fetch('/api/auth/siwf/status', { method: 'POST', credentials: 'same-origin' });
      const body = await response.json();
      if (!response.ok || !body.success) {
        setStep({ kind: 'error', message: body.error || 'Sign-in failed. Try again.' });
        return;
      }
      if (body.data.state === 'completed' && body.data.user) {
        setStep({ kind: 'confirm', user: body.data.user });
        return;
      }
      pollTimer.current = setTimeout(poll, POLL_INTERVAL_MS);
    } catch {
      pollTimer.current = setTimeout(poll, POLL_INTERVAL_MS * 2);
    }
  }, []);

  const startSignIn = async () => {
    try {
      const response = await fetch('/api/auth/siwf/start', { method: 'POST', credentials: 'same-origin' });
      const body = await response.json();
      if (!response.ok || !body.success) {
        setStep({ kind: 'error', message: body.error || 'Could not start Farcaster sign-in.' });
        return;
      }
      setStep({ kind: 'signingIn', url: body.data.url });
      pollTimer.current = setTimeout(poll, POLL_INTERVAL_MS);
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
    if (params.redirectUri) {
      window.location.href = withParams(params.redirectUri, { status: 'cancelled' });
    }
  };

  const switchAccount = async () => {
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
            <Body>Sign in with Farcaster to let this device access your co.lab collaborations.</Body>
            <Actions>
              <PrimaryButton onClick={startSignIn}>Sign in with Farcaster</PrimaryButton>
              <SecondaryButton onClick={cancel}>Cancel</SecondaryButton>
            </Actions>
          </>
        )}

        {step.kind === 'signingIn' && (
          <>
            <Body>Approve the sign-in in Farcaster. On another device, scan this code.</Body>
            <QrWrapper>
              <QRCode value={step.url} size={180} />
            </QrWrapper>
            <Actions>
              <LinkButton href={step.url}>Open Farcaster</LinkButton>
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

        {step.kind === 'error' && <ErrorText role="alert">{step.message}</ErrorText>}
      </Card>
    </Page>
  );
}
