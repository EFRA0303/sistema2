'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CrudTable } from '@/components/CrudTable';
import { NewSaleModal, PayModal, SaleDetail } from '@/components/sales';
import { Pill, Tabs } from '@/components/ui';
import { L, fmtDate, fmtDateTime, money, opts } from '@/lib/format';

export default function SalesPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState('notes'); const [rk, setRk] = useState(0);
  const [pay, setPay] = useState<any>(); const [detail, setDetail] = useState<string>(); const [neu, setNeu] = useState(false);
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Notas de venta</h1><p>Comprobantes internos, anticipos, pagos parciales y saldos pendientes (sin facturación fiscal)</p></div></div>
      <Tabs tabs={[['notes', 'Notas de venta'], ['payments', 'Cobros registrados']]} value={tab} onChange={setTab} />
      {tab === 'notes' ? (
        <>
          <CrudTable endpoint="sales" module="sales" hideAdd allowEdit={false} searchable refreshKey={rk}
            extraHeader={can('sales', 'create') ? <button className="btn primary" onClick={() => setNeu(true)}>+ Nueva nota de venta</button> : null}
            filters={[{ name: 'status', label: 'Estado', options: opts('sale') }]}
            columns={[
              { key: 'number', label: 'Nota', render: (r) => <b>{r.number}</b> }, { key: 'soldOn', label: 'Fecha', render: (r) => fmtDate(r.soldOn) },
              { key: 'patient', label: 'Paciente', render: (r) => <Link href={`/patients/${r.patientId}`}>{r.patient?.firstName} {r.patient?.lastName}</Link> }, { key: 'concept', label: 'Concepto' },
              { key: 'total', label: 'Total', right: true, render: (r) => money(r.total) }, { key: 'paid', label: 'Pagado', right: true, render: (r) => money(r.paid) },
              { key: 'balance', label: 'Saldo', right: true, render: (r) => <b>{money(r.balance)}</b> }, { key: 'status', label: 'Estado', render: (r) => <Pill value={r.status} label={L.sale[r.status]} /> },
            ]}
            rowActions={(r, rl) => (<>
              {['pending', 'partial'].includes(r.status) && can('sales', 'edit') && <button className="btn link" onClick={() => setPay(r)}>Cobrar</button>}
              <button className="btn link" onClick={() => setDetail(r.id)}>Detalle</button>
              {r.status !== 'cancelled' && can('sales', 'authorize') && <button className="btn link" style={{ color: 'var(--bad)' }} onClick={async () => { const reason = prompt('Motivo de anulación:'); if (reason) { try { await api(`/sales/${r.id}/cancel`, { method: 'PATCH', body: { reason } }); rl(); } catch (e: any) { alert(e.message); } } }}>Anular</button>}
            </>)} fields={[]} />
          {pay && <PayModal note={pay} onClose={() => setPay(undefined)} onDone={() => setRk((x) => x + 1)} />}
          {detail && <SaleDetail id={detail} onClose={() => setDetail(undefined)} />}
          {neu && <NewSaleModal onClose={() => setNeu(false)} onDone={() => setRk((x) => x + 1)} />}
        </>
      ) : (
        <CrudTable endpoint="payments" module="sales" hideAdd allowEdit={false} fields={[]}
          filters={[{ name: 'method', label: 'Método', options: opts('method') }]}
          columns={[
            { key: 'paidAt', label: 'Fecha', render: (r) => fmtDateTime(r.paidAt) }, { key: 'n', label: 'Nota', render: (r) => r.saleNote?.number },
            { key: 'p', label: 'Paciente', render: (r) => `${r.saleNote?.patient?.firstName ?? ''} ${r.saleNote?.patient?.lastName ?? ''}` },
            { key: 'method', label: 'Método', render: (r) => L.method[r.method] }, { key: 'type', label: 'Tipo', render: (r) => L.ptype[r.type] }, { key: 'reference', label: 'Referencia' },
            { key: 'amount', label: 'Monto', right: true, render: (r) => <b>{money(r.amount)}</b> },
          ]} />
      )}
    </div>
  );
}
