import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { Container, Main, Title, Description } from '@/components/Layout';
import { GuestCollaborationCard } from '@/components/GuestCollaborationCard';
import type { PublicCollaborationView } from '@/lib/guest-links';

type Visit =
  | { kind: 'loading' }
  | { kind: 'missing' }
  | { kind: 'open'; email: string; collaboration: PublicCollaborationView };

export default function DirectLinkPage() {
  const router = useRouter();
  const token = typeof router.query.token === 'string' ? router.query.token : '';
  const [visit, setVisit] = useState<Visit>({ kind: 'loading' });

  useEffect(() => {
    if (!router.isReady) return;
    if (!token) {
      setVisit({ kind: 'missing' });
      return;
    }
    let cancelled = false;
    fetch(`/api/direct/${encodeURIComponent(token)}`)
      .then(async (response) => {
        const body = await response.json();
        if (cancelled) return;
        if (!response.ok || !body.success) {
          setVisit({ kind: 'missing' });
          return;
        }
        setVisit(body.data as Visit);
      })
      .catch(() => {
        if (!cancelled) setVisit({ kind: 'missing' });
      });
    return () => {
      cancelled = true;
    };
  }, [router.isReady, token]);

  const title = visit.kind === 'open' ? visit.collaboration.title : 'Direct link';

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
            <Description>This direct link is not available.</Description>
          </>
        ) : null}
        {visit.kind === 'open' ? (
          <GuestCollaborationCard
            collaboration={visit.collaboration}
            note={`Saved for ${visit.email}. This link does not expire. The owner can still turn it off.`}
          />
        ) : null}
      </Main>
    </Container>
  );
}
