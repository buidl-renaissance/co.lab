import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { GUEST_LINK_DURATION_DAYS, DEFAULT_GUEST_LINK_DAYS } from '@/lib/guest-links';

const ACCESS_TOKEN_KEY = 'mcp_access_token';

type GuestLink = {
  id: string;
  url: string;
  days: number;
  expiresAt: string;
  createdAt: string;
  savedEmails: string[];
};

const Panel = styled.section`
  width: 100%;
  max-width: 720px;
  margin: 1.25rem auto 0;
  padding: 1rem 1rem 1.15rem;
  border: 1px solid ${({ theme }) => theme.border};
  border-radius: 12px;
  background: ${({ theme }) => theme.surface};
  text-align: left;
`;

const Title = styled.h2`
  margin: 0 0 0.35rem;
  font-size: 1.05rem;
  color: ${({ theme }) => theme.text};
`;

const Help = styled.p`
  margin: 0 0 0.9rem;
  color: ${({ theme }) => theme.textSecondary};
  font-size: 0.92rem;
  line-height: 1.45;
`;

const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  align-items: center;
`;

const Select = styled.select`
  padding: 0.55rem 0.7rem;
  border-radius: 8px;
  border: 1px solid ${({ theme }) => theme.border};
  background: ${({ theme }) => theme.background};
  color: ${({ theme }) => theme.text};
  font-size: 0.95rem;
`;

const Action = styled.button`
  padding: 0.55rem 0.9rem;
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

const Quiet = styled.button`
  padding: 0.35rem 0.6rem;
  border: 1px solid ${({ theme }) => theme.border};
  border-radius: 8px;
  background: transparent;
  color: ${({ theme }) => theme.text};
  cursor: pointer;
`;

const ErrorText = styled.p`
  margin: 0.7rem 0 0;
  color: #c0392b;
  font-size: 0.9rem;
`;

const List = styled.ul`
  list-style: none;
  margin: 0.9rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
`;

const Item = styled.li`
  padding-top: 0.7rem;
  border-top: 1px solid ${({ theme }) => theme.border};
`;

const Url = styled.p`
  margin: 0.2rem 0;
  word-break: break-all;
  font-size: 0.9rem;
  color: ${({ theme }) => theme.text};
`;

const Meta = styled.p`
  margin: 0;
  font-size: 0.82rem;
  color: ${({ theme }) => theme.textSecondary};
`;

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

export function GuestLinkPanel({ collaborationId }: { collaborationId: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [days, setDays] = useState<number>(DEFAULT_GUEST_LINK_DAYS);
  const [links, setLinks] = useState<GuestLink[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (accessToken: string) => {
      const response = await fetch(`/api/collaborations/${encodeURIComponent(collaborationId)}/guest-link`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const body = await response.json();
      if (!response.ok || !body.success) {
        throw new Error(body.error || 'Could not load guest links.');
      }
      setLinks(body.data as GuestLink[]);
    },
    [collaborationId]
  );

  useEffect(() => {
    const accessToken = window.localStorage.getItem(ACCESS_TOKEN_KEY);
    setToken(accessToken);
    setReady(true);
    if (!accessToken) return;
    load(accessToken).catch((e: unknown) => {
      setError(e instanceof Error ? e.message : 'Could not load guest links.');
    });
  }, [load]);

  const createLink = async () => {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/collaborations/${encodeURIComponent(collaborationId)}/guest-link`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ days }),
      });
      const body = await response.json();
      if (!response.ok || !body.success) {
        throw new Error(body.error || 'Could not create a guest link.');
      }
      await load(token);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create a guest link.');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/collaborations/${encodeURIComponent(collaborationId)}/guest-link`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ id }),
      });
      const body = await response.json();
      if (!response.ok || !body.success) {
        throw new Error(body.error || 'Could not turn off that link.');
      }
      await load(token);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not turn off that link.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel>
      <Title>Guest link</Title>
      <Help>
        A guest link opens this collaboration until the window you pick. Seven days is the default. Someone who
        opens it can enter an email to save a direct link that keeps working after the guest link expires.
      </Help>
      {!ready ? null : !token ? (
        <Help>Sign in on co.lab in this browser to create a guest link.</Help>
      ) : (
        <Row>
          <Select
            aria-label="How long the guest link lasts"
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
            disabled={busy}>
            {GUEST_LINK_DURATION_DAYS.map((option) => (
              <option key={option} value={option}>
                {option === 1 ? '1 day' : `${option} days`}
              </option>
            ))}
          </Select>
          <Action type="button" onClick={createLink} disabled={busy}>
            {busy ? 'Working…' : 'Create guest link'}
          </Action>
        </Row>
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {links.length > 0 ? (
        <List>
          {links.map((link) => (
            <Item key={link.id}>
              <Url>{link.url}</Url>
              <Meta>
                {link.days} {link.days === 1 ? 'day' : 'days'} · expires {formatWhen(link.expiresAt)}
                {link.savedEmails.length > 0 ? ` · saved by ${link.savedEmails.join(', ')}` : ''}
              </Meta>
              <Row style={{ marginTop: '0.45rem' }}>
                <Quiet type="button" onClick={() => navigator.clipboard?.writeText(link.url)} disabled={busy}>
                  Copy
                </Quiet>
                <Quiet type="button" onClick={() => revoke(link.id)} disabled={busy}>
                  Turn off
                </Quiet>
              </Row>
            </Item>
          ))}
        </List>
      ) : null}
    </Panel>
  );
}
