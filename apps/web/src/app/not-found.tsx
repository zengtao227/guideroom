'use client';

import Link from 'next/link';
import { useTranslation } from '@/contexts/LanguageContext';

export default function NotFound() {
  const { t } = useTranslation();
  const { notFound: n } = t;

  return (
    <main className="min-h-screen bg-slate-50 px-6 py-12 text-slate-950">
      <section className="mx-auto max-w-xl rounded-3xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
        <h1 className="text-3xl font-bold">{n.heading}</h1>
        <p className="mt-3 text-slate-600">{n.hint}</p>
        <Link
          href="/"
          className="mt-8 block w-full rounded-full bg-slate-950 px-5 py-4 text-center text-sm font-semibold text-white"
        >
          {n.home}
        </Link>
      </section>
    </main>
  );
}
