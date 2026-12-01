import React from 'react';
import styled from 'styled-components';
import type { PublicCollaborationView } from '@/lib/guest-links';

const Card = styled.article`
  width: 100%;
  max-width: 720px;
  margin: 1.5rem auto;
  padding: 1.25rem 1.25rem 1.5rem;
  border: 1px solid ${({ theme }) => theme.border};
  border-radius: 12px;
  background: ${({ theme }) => theme.surface};
  text-align: left;
`;

const Kicker = styled.p`
  margin: 0 0 0.35rem;
  font-size: 0.8rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: ${({ theme }) => theme.textSecondary};
`;

const Heading = styled.h1`
  margin: 0 0 0.75rem;
  font-size: 1.7rem;
  line-height: 1.2;
  color: ${({ theme }) => theme.text};
`;

const Body = styled.p`
  margin: 0 0 0.75rem;
  color: ${({ theme }) => theme.text};
  line-height: 1.5;
  white-space: pre-wrap;
`;

const Muted = styled.p`
  margin: 0;
  color: ${({ theme }) => theme.textSecondary};
  line-height: 1.5;
`;

export function GuestCollaborationCard({
  collaboration,
  note,
}: {
  collaboration: PublicCollaborationView;
  note?: string;
}) {
  return (
    <Card>
      <Kicker>{collaboration.templateName}</Kicker>
      <Heading>{collaboration.title}</Heading>
      {collaboration.description ? <Body>{collaboration.description}</Body> : null}
      {collaboration.summary ? <Body>{collaboration.summary}</Body> : null}
      {note ? <Muted>{note}</Muted> : null}
    </Card>
  );
}
