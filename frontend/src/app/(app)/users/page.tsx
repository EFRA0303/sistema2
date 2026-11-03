'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CrudTable } from '@/components/CrudTable';
import { Err, Pill, Tabs } from '@/components/ui';
import { fmtDateTime } from '@/lib/format';

const MODULES: Record<string, string> = {
  dashboard: 'Dashboard y alertas', patients: 'Pacientes (expediente)', files: 'Fotografías y documentos', consents: 'Consentimientos', assessments: 'Valoraciones', measurements: 'Medidas corporales',
  'patient-treatments': 'Tratamientos del paciente', sessions: 'Sesiones', appointments: 'Citas', catalog: 'Catálogo', physiotherapists: 'Fisioterapeutas', inventory: 'Inventario', sales: 'Notas de venta y cobros',
  users: 'Usuarios y roles', audit: 'Auditoría', reports: 'Reportes',
};
const ACTIONS: [string, string][] = [['view', 'Ver'], ['create', 'Crear'], ['edit', 'Editar'], ['delete', 'Eliminar'], ['authorize', 'Autorizar']];

function Roles() {
  const { can } = useAuth();
  const [roles, setRoles] = useState<any[]>([]); const [id, setId] = useState(''); const [perm, setPerm] = useState<Record<string, string[]>>({});
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  useEffect(() => { api('/roles').then((r) => { setRoles(r.data); if (r.data[0]) { setId(r.data[0].id); setPerm(r.data[0].permissions); } }); }, []);
  const role = roles.find((r) => r.id === id);
  const locked = role?.name === 'Administrador' || !can('users', 'edit');
  const toggle = (m: string, a: string) => setPerm((p) => { const cur = new Set(p[m] || []); cur.has(a) ? cur.delete(a) : cur.add(a); return { ...p, [m]: [...cur] }; });
  async function save() {
    setErr(''); setMsg('');
    try { const r = await api(`/roles/${id}`, { method: 'PATCH', body: { permissions: perm } }); setRoles((x) => x.map((y) => (y.id === id ? r : y))); setMsg('Permisos guardados. Se aplican de inmediato.'); } catch (e: any) { setErr(e.message); }
  }
  return (
    <div className="stack">
      <div className="row wrap">{roles.map((r) => <button key={r.id} className={'btn' + (r.id === id ? ' primary' : '')} onClick={() => { setId(r.id); setPerm(r.permissions); setMsg(''); }}>{r.name}</button>)}</div>
      {role && <p className="muted" style={{ margin: 0 }}>{role.description}{locked && ' · (solo lectura)'}</p>}
      <div className="table-wrap"><table className="t perm-table"><thead><tr><th>Módulo</th>{ACTIONS.map(([, l]) => <th key={l}>{l}</th>)}</tr></thead>
        <tbody>{Object.entries(MODULES).map(([m, l]) => <tr key={m}><td>{l}</td>{ACTIONS.map(([a]) => <td key={a}><input type="checkbox" disabled={locked} checked={(perm[m] || []).includes(a)} onChange={() => toggle(m, a)} /></td>)}</tr>)}</tbody></table></div>
      <Err msg={err} />{msg && <div className="okmsg">{msg}</div>}
      {!locked && <div><button className="btn primary" onClick={save}>Guardar permisos</button></div>}
    </div>
  );
}

export default function UsersPage() {
  const [tab, setTab] = useState('users');
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Usuarios, roles y permisos</h1><p>Permisos granulares por módulo: ver, crear, editar, eliminar y autorizar</p></div></div>
      <Tabs tabs={[['users', 'Usuarios'], ['roles', 'Roles y permisos']]} value={tab} onChange={setTab} />
      {tab === 'roles' ? <Roles /> : (
        <CrudTable endpoint="users" module="users" noun="usuario" addLabel="Nuevo usuario" searchable
          fields={[
            { name: 'fullName', label: 'Nombre completo', required: true }, { name: 'email', label: 'Correo', type: 'email', required: true }, { name: 'phone', label: 'Teléfono' },
            { name: 'roleId', label: 'Rol', type: 'select', required: true, optionsFrom: { endpoint: 'roles', label: (r) => r.name } },
            { name: 'password', label: 'Contraseña', type: 'password', help: 'Mínimo 8 caracteres. Al editar, déjela vacía para no cambiarla.' }, { name: 'active', label: 'Estado', type: 'checkbox', placeholder: 'Activo', default: true },
          ]}
          columns={[{ key: 'fullName', label: 'Usuario', render: (r) => <b>{r.fullName}</b> }, { key: 'email', label: 'Correo' }, { key: 'role', label: 'Rol', render: (r) => r.role?.name }, { key: 'last', label: 'Último acceso', render: (r) => fmtDateTime(r.lastLoginAt) },
            { key: 'active', label: 'Estado', render: (r) => <Pill value={r.active ? 'ok' : 'mute'} label={r.active ? 'Activo' : 'Inactivo'} /> }]} />
      )}
    </div>
  );
}
