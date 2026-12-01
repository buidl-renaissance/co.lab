import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import styled from 'styled-components';
import { Container, Main, Title, Description } from '@/components/Layout';
import { GuestCollaborationCard } from '@/components/GuestCollaborationCard';
import type { PublicCollaborationView } from '@/lib/guest-links';

type Visit =
  | { kind: 'loading' }
  | { kind: 'missing'; message: string }
  | { kind: 'expired'; expiresAt: string; title: string }
  | { kind: 'open'; expiresAt: string; collaboration: PublicCollaborationView };

const Form = styled.form`
  width: 100%;
  max-width: 720px;
  margin: 0 auto 2rem;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  text-align: left;
`;

const Label = styled.label`
  font-weight: 600;
  color: ${({ theme }) => theme.text};
`;

const Input = styled.input`
  padding: 0.75rem 0.8rem;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.border};
  background: ${({ theme }) => theme.surface};
  color: ${({ theme }) => theme.text};
  font-size: 1rem;
`;

const Button = styled.button`
  align-self: flex-start;
  padding: 0.7rem 1rem;
  border: none;
  border-radius: 8px;
  background: ${({ theme }) => theme.accent};
  color: white;
  font-weight: 600;
  cursor: pointer;

  &:disabled {
    opacity: 0.6;
    cursor: default;
  }
`;

const Note = styled.p`
  margin: 0;
  color: ${({ theme }) => theme.textSecondary};
  line-height: 1.45;
`;

const Direct = styled.p`
  margin: 0;
  word-break: break-all;
  color: ${({ theme }) => theme.text};
  font-weight: 600;
`;

const ErrorText = styled.p`
  margin: 0;
  color: #c0392b;
`;

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

export default function GuestLinkPage() {
  const router = useRouter();
  const token = typeof router.query.token === 'string' ? router.query.token : '';
  const [visit, setVisit] = useState<Visit>({ kind: 'loading' });
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [directUrl, setDirectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!router.isReady) return;
    if (!token) {
      setVisit({ kind: 'missing', message: 'This link is not available.' });
      return;
    }
    let cancelled = false;
    fetch(`/api/guest/${encodeURIComponent(token)}`)
      .then(async (response) => {
        const body = await response.json();
        if (cancelled) return;
        if (!response.ok || !body.success) {
          setVisit({ kind: 'missing', message: body.error || 'This link is not available.' });
          return;
        }
        setVisit(body.data as Visit);
      })
      .catch(() => {
        if (!cancelled) setVisit({ kind: 'missing', message: 'This link is not available.' });
      });
    return () => {
      cancelled = true;
    };
  }, [router.isReady, token]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/guest/${encodeURIComponent(token)}/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const body = await response.json();
      if (!response.ok || !body.success) {
        throw new Error(body.error || 'Could not save that email.');
      }
      setDirectUrl(body.data.directUrl as string);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that email.');
    } finally {
      setSaving(false);
    }
  };

  const title =
    visit.kind === 'open' ? visit.collaboration.title : visit.kind === 'expired' ? visit.title : 'Guest link';

  return (
    <Container>
      <Head>
        <title>{title} | Co.Lab</title>
      </Head>
      <Main layout="left">
        {visit.kind === 'loading' ? <Description>Opening this link…</Description> : null}
        {visit.kind === 'missing' ? (
          <>
            <Title>Link unavailable</Title>
            <Description>{visit.message}</Description>
          </>
        ) : null}
        {visit.kind === 'expired' ? (
          <>
            <Title>{visit.title}</Title>
            <Description>This guest link expired on {formatWhen(visit.expiresAt)}.</Description>
          </>
        ) : null}
        {visit.kind === 'open' ? (
          <GuestCollaborationCard
            collaboration={visit.collaboration}
            note={`This guest link works until ${formatWhen(visit.expiresAt)}.`}
          />
        ) : null}
        {visit.kind === 'open' || visit.kind === 'expired' ? (
          <Form onSubmit={save}>
            <Label htmlFor="guest-email">Email</Label>
            <Note>
              {visit.kind === 'open'
                ? 'Enter your email to save a direct link that does not expire. Copy it when it appears. The same email on this page will show it again, including after the guest link expires.'
                : 'If you saved this guest link with your email before it expired, enter that email to get the direct link again.'}
            </Note>
            <Input
              id="guest-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save direct link'}
            </Button>
            {error ? <ErrorText>{error}</ErrorText> : null}
            {directUrl ? (
              <>
                <Note>This direct link keeps working after the guest link expires. The owner can still turn it off.</Note>
                <Direct>{directUrl}</Direct>
                <Button type="button" onClick={() => navigator.clipboard?.writeText(directUrl)}>
                  Copy direct link
                </Button>
              </>
            ) : null}
          </Form>
        ) : null}
      </Main>
    </Container>
  );
}
