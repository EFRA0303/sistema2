'use client';
import { WhatsAppConfirm } from '@/components/WhatsAppConfirm';
import Link from 'next/link';
import { AppointmentList } from '@/components/AppointmentList';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CrudTable, FormModal } from '@/components/CrudTable';
import { AppointmentActions } from '@/components/AppointmentActions';
import { Agenda } from '@/components/Agenda';
import { Unclosed, UnclosedBanner } from '@/components/Unclosed';
import { useUnclosed } from '@/lib/unclosed';
import { useSearchParams } from 'next/navigation';
import { ApptSlots } from '@/components/ApptSlots';
import { APPT_FIELDS, apptColumns } from '@/components/patient/tabs3';
import { Modal, Pill, Tabs } from '@/components/ui';
import { L, fmtDate, fmtDateTime, fmtTime, opts } from '@/lib/format';

export default function AppointmentsPage() {
  const { can } = useAuth();
  const sp = useSearchParams(); const { rows: late } = useUnclosed();
  const [tab, setTab] = useState(sp.get('tab') === 'unclosed' ? 'unclosed' : 'week'); const [created, setCreated] = useState<any>(null);
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Citas</h1><p>Agenda de fisioterapeutas: confirmación, reprogramación, cancelación y control de asistencia</p></div></div>
      <UnclosedBanner onOpen={() => setTab('unclosed')} />
      <Tabs tabs={[['week', 'Agenda'], ['list', 'Lista'], ['unclosed', late.length ? `Por cerrar (${late.length})` : 'Por cerrar']]} value={tab} onChange={setTab} />
      {tab === 'week' ? <Agenda /> : tab === 'unclosed' ? <Unclosed /> : (
        <AppointmentList onCreated={setCreated} />
      )}
      {created && <WhatsAppConfirm appt={created} onClose={() => setCreated(null)} />}
    </div>
  );
}
