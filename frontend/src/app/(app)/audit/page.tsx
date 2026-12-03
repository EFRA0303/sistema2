'use client';
import { useState } from 'react';
import { CrudTable } from '@/components/CrudTable';
import { Modal, Pill } from '@/components/ui';
import { L, fmtDateTime, opts } from '@/lib/format';

export default function AuditPage() {
  const [sel, setSel] = useState<any>();
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Auditoría</h1><p>Inicios y cierres de sesión, creaciones, modificaciones (con valores anteriores), eliminaciones y consultas de expedientes</p></div></div>
      <CrudTable endpoint="audit-logs" module="audit" hideAdd allowEdit={false} searchable fields={[]}
        filters={[{ name: 'action', label: 'Acción', options: opts('action') }]}
        columns={[
          { key: 'createdAt', label: 'Fecha', render: (r) => <span className="nowrap">{fmtDateTime(r.createdAt)}</span> }, { key: 'userEmail', label: 'Usuario', render: (r) => r.userEmail ?? '—' },
          { key: 'action', label: 'Acción', render: (r) => <Pill value={['delete', 'login_failed'].includes(r.action) ? 'bad' : r.action === 'update' ? 'warn' : r.action === 'create' ? 'ok' : 'mute'} label={L.action[r.action] ?? r.action} /> },
          { key: 'entity', label: 'Módulo' }, { key: 'entityId', label: 'Registro', render: (r) => <span className="small muted">{r.entityId?.slice(0, 8) ?? '—'}</span> }, { key: 'ip', label: 'IP' },
        ]}
        rowActions={(r) => (r.detail ? <button className="btn link" onClick={() => setSel(r)}>Detalle</button> : null)} />
      {sel && <Modal title="Detalle del evento" onClose={() => setSel(undefined)} wide><pre style={{ whiteSpace: 'pre-wrap', fontSize: 12.5, background: 'var(--surface-soft)', padding: 12, borderRadius: 8 }}>{JSON.stringify(sel.detail, null, 2)}</pre></Modal>}
    </div>
  );
}
