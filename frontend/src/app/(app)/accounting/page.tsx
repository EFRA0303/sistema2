'use client';
import { useState } from 'react';
import { Accounts, Expenses, Income, Receivables, Summary, useReceivables } from '@/components/Accounting';
import { Tabs } from '@/components/ui';
import { useAuth } from '@/lib/auth';

export default function AccountingPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState('summary'); const [search, setSearch] = useState('');
  const rcv = useReceivables(can('accounting', 'view'));
  if (!can('accounting', 'view')) return <div className="card">No tiene permiso para ver Contabilidad.</div>;
  return (
    <div className="stack">
      <div><h1>Contabilidad</h1><div className="muted">Ingresos con su recibo, estado de cuentas de los pacientes, egresos del spa y caja por fecha</div></div>
      <Tabs tabs={[['summary', 'Resumen y caja'], ['income', 'Ingresos'], ['receivables', rcv.count ? `Por cobrar (${rcv.count})` : 'Por cobrar'], ['accounts', 'Estado de cuentas'], ['expenses', 'Egresos']]} value={tab} onChange={(v) => { setSearch(''); setTab(v); }} />
      {tab === 'summary' && <Summary />}
      {tab === 'income' && <Income key={search} initialSearch={search} />}
      {tab === 'receivables' && <Receivables state={rcv} />}
      {tab === 'accounts' && <Accounts onReceipts={(op) => { setSearch(op); setTab('income'); }} />}
      {tab === 'expenses' && <Expenses />}
    </div>
  );
}
