'use client';

import { useSyncExternalStore } from 'react';
import { useTranslation } from '@/contexts/LanguageContext';

const neverChanges = () => () => undefined;

// The server does not know the visitor's time zone, so the text is only filled in on the client.
export function LocalTime({ value }: { value: string }) {
  const { locale } = useTranslation();
  const text = useSyncExternalStore(
    neverChanges,
    () => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)),
    () => '',
  );

  return <time dateTime={value}>{text}</time>;
}
