'use client';
import { StatusMenu, ACCOUNT_OPTS } from '@/components/StatusMenu';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FormModal, type FieldDef } from '@/components/CrudTable';
import { Dropdown } from '@/components/Dropdown';
import { Avatar } from '@/components/Avatar';
import { Err, Modal, Pill, Tabs } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { Select } from '@/components/Select';
import { fmtDateTime } from '@/lib/format';
import { ago, MODULE_LABELS, usePresence } from '@/components/Presence';

const MODULES: Record<string, string> = {
  dashboard: 'Dashboard y alertas', patients: 'Pacientes (expediente)', files: 'Fotografías y documentos', consents: 'Consentimientos', assessments: 'Valoraciones', measurements: 'Medidas corporales',
  'patient-treatments': 'Tratamientos del paciente', sessions: 'Sesiones', appointments: 'Citas', catalog: 'Catálogo', physiotherapists: 'Fisioterapeutas', inventory: 'Inventario', sales: 'Recibos de pago y cobros',
  users: 'Usuarios y roles', audit: 'Auditoría', reports: 'Reportes', company: 'Empresa y apariencia del login',
};
const ACTIONS: [string, string][] = [['view', 'Ver'], ['create', 'Crear'], ['edit', 'Editar'], ['delete', 'Eliminar'], ['authorize', 'Autorizar']];

function PermMatrix({ perm, base, locked, onToggle }: { perm: Record<string, string[]>; base?: Record<string, string[]>; locked: boolean; onToggle: (m: string, a: string) => void }) {
  return (
    <div className="table-wrap"><table className="t perm-table"><thead><tr><th>Módulo</th>{ACTIONS.map(([, l]) => <th key={l}>{l}</th>)}</tr></thead>
      <tbody>{Object.entries(MODULES).map(([m, l]) => <tr key={m}><td>{l}</td>{ACTIONS.map(([a]) => {
        const on = (perm[m] || []).includes(a); const was = base ? (base[m] || []).includes(a) : on;
        const cls = base && on !== was ? (on ? 'pm-add' : 'pm-rem') : '';
        return <td key={a} className={cls} title={cls === 'pm-add' ? 'Permiso extra (no lo da el rol)' : cls === 'pm-rem' ? 'Permiso quitado (el rol lo da)' : undefined}><input type="checkbox" disabled={locked} checked={on} onChange={() => onToggle(m, a)} /></td>;
      })}</tr>)}</tbody></table></div>
  );
}

function Roles() {
  const { can } = useAuth();
  const [roles, setRoles] = useState<any[]>([]); const [id, setId] = useState(''); const [perm, setPerm] = useState<Record<string, string[]>>({});
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const [form, setForm] = useState<null | { mode: 'new' | 'edit'; name: string; description: string; copy: string }>(null); const [fErr, setFErr] = useState('');
  const load = (select?: string) => api('/roles').then((r) => { setRoles(r.data); const pick = r.data.find((x: any) => x.id === (select ?? id)) ?? r.data[0]; if (pick) { setId(pick.id); setPerm(pick.permissions); } });
  useEffect(() => { load(); }, []); // eslint-disable-line
  const role = roles.find((r) => r.id === id);
  const isAdminRole = role?.name === 'Administrador';
  const locked = isAdminRole || !can('users', 'edit');
  const toggle = (m: string, a: string) => setPerm((p) => { const cur = new Set(p[m] || []); cur.has(a) ? cur.delete(a) : cur.add(a); return { ...p, [m]: [...cur] }; });
  async function save() {
    setErr(''); setMsg('');
    try { const r = await api(`/roles/${id}`, { method: 'PATCH', body: { permissions: perm } }); setRoles((x) => x.map((y) => (y.id === id ? r : y))); setMsg('Permisos guardados. Se aplican de inmediato.'); } catch (e: any) { setErr(e.message); }
  }
  async function submitForm(e: React.FormEvent) {
    e.preventDefault(); setFErr('');
    try {
      if (form!.mode === 'new') {
        const src = roles.find((r) => r.id === form!.copy);
        const r = await api('/roles', { method: 'POST', body: { name: form!.name, description: form!.description, permissions: src?.permissions ?? {} } });
        await load(r.id); setMsg(`Rol «${r.name}» creado. Ajusta sus permisos y guarda.`);
      } else { await api(`/roles/${id}`, { method: 'PATCH', body: { name: form!.name, description: form!.description } }); await load(id); setMsg('Rol actualizado.'); }
      setForm(null);
    } catch (e: any) { setFErr(e.message); }
  }
  async function remove() {
    if (!role || !confirm(`¿Eliminar el rol «${role.name}»? Esta acción quedará registrada en auditoría.`)) return;
    setErr(''); setMsg('');
    try { await api(`/roles/${id}`, { method: 'DELETE' }); await load(roles.find((r) => r.id !== id)?.id); setMsg('Rol eliminado.'); } catch (e: any) { setErr(e.message); }
  }
  return (
    <div className="stack">
      <div className="row wrap">
        {roles.map((r) => <button key={r.id} className={'btn' + (r.id === id ? ' primary' : '')} onClick={() => { setId(r.id); setPerm(r.permissions); setMsg(''); setErr(''); }}>{r.name}</button>)}
        {can('users', 'create') && <button className="btn" onClick={() => { setFErr(''); setForm({ mode: 'new', name: '', description: '', copy: '' }); }}>+ Nuevo rol</button>}
      </div>
      {role && (
        <div className="row wrap" style={{ justifyContent: 'space-between' }}>
          <p className="muted" style={{ margin: 0 }}>{role.description || 'Sin descripción'}{locked && ' · (solo lectura)'}</p>
          {!isAdminRole && <div className="row">
            {can('users', 'edit') && <button className="btn sm" onClick={() => { setFErr(''); setForm({ mode: 'edit', name: role.name, description: role.description ?? '', copy: '' }); }}>Editar nombre</button>}
            {can('users', 'delete') && <button className="btn sm danger icon-del" title="Eliminar rol" aria-label="Eliminar rol" onClick={remove}><Icon name="trash" size={16} /></button>}
          </div>}
        </div>
      )}
      <PermMatrix perm={perm} locked={locked} onToggle={toggle} />
      <Err msg={err} />{msg && <div className="okmsg">{msg}</div>}
      {!locked && <div><button className="btn primary" onClick={save}>Guardar permisos</button></div>}
      {form && (
        <Modal title={form.mode === 'new' ? 'Nuevo rol' : 'Editar rol'} onClose={() => setForm(null)}>
          <form onSubmit={submitForm}>
            <div className="form">
              <div className="full"><label className="f req">Nombre del rol</label><input className="input" required maxLength={40} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ej. Secretaria de reservas" autoFocus /></div>
              <div className="full"><label className="f">Descripción</label><input className="input" maxLength={200} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Para qué sirve este rol" /></div>
              {form.mode === 'new' && <div className="full"><label className="f">Copiar permisos de</label>
                <Select className="input" value={form.copy} onChange={(e) => setForm({ ...form, copy: e.target.value })}><option value="">— Empezar sin permisos —</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select>
                <div className="small muted">Después de crearlo marcas lo que puede hacer y guardas.</div></div>}
            </div>
            <Err msg={fErr} />
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}><button type="button" className="btn" onClick={() => setForm(null)}>Cancelar</button><button className="btn primary">{form.mode === 'new' ? 'Crear rol' : 'Guardar'}</button></div>
          </form>
        </Modal>
      )}
    </div>
  );
}

/** Permisos particulares de un usuario: parte de los del rol y marca lo que se le agrega o se le quita. */
function UserPerms({ user, onClose, onSaved }: { user: any; onClose: () => void; onSaved: () => void }) {
  const base: Record<string, string[]> = user.role?.permissions ?? {};
  const [perm, setPerm] = useState<Record<string, string[]>>(() => {
    const out: Record<string, string[]> = JSON.parse(JSON.stringify(base));
    for (const [m, acts] of Object.entries<any>(user.permissionOverrides ?? {})) { const s = new Set(out[m] ?? []); for (const [a, on] of Object.entries<boolean>(acts)) on ? s.add(a) : s.delete(a); out[m] = [...s]; }
    return out;
  });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const toggle = (m: string, a: string) => setPerm((p) => { const cur = new Set(p[m] || []); cur.has(a) ? cur.delete(a) : cur.add(a); return { ...p, [m]: [...cur] }; });
  const diff = () => {
    const o: Record<string, Record<string, boolean>> = {};
    for (const m of Object.keys(MODULES)) for (const [a] of ACTIONS) { const now = (perm[m] || []).includes(a), was = (base[m] || []).includes(a); if (now !== was) (o[m] ??= {})[a] = now; }
    return o;
  };
  const n = Object.values(diff()).reduce((t, x) => t + Object.keys(x).length, 0);
  async function save() {
    setBusy(true); setErr('');
    try { await api(`/users/${user.id}`, { method: 'PATCH', body: { permissionOverrides: diff() } }); onSaved(); onClose(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  const admin = user.role?.name === 'Administrador';
  return (
    <Modal title={`Permisos de ${user.fullName}`} onClose={onClose} wide>
      <p className="muted" style={{ marginTop: 0 }}>Rol base: <b>{user.role?.name}</b>. Marca lo que esta persona puede hacer además (<span className="pm-tag pm-add">extra</span>) o quítale lo que el rol sí permite (<span className="pm-tag pm-rem">quitado</span>). Los cambios solo afectan a este usuario.</p>
      {admin ? <p className="okmsg">El Administrador siempre tiene todos los permisos.</p> : <PermMatrix perm={perm} base={base} locked={false} onToggle={toggle} />}
      <Err msg={err} />
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 16 }}>
        <button type="button" className="btn" disabled={admin || n === 0} onClick={() => setPerm(JSON.parse(JSON.stringify(base)))}>Restablecer al rol</button>
        <div className="row"><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy || admin} onClick={save}>{busy ? 'Guardando…' : n ? `Guardar (${n} cambio${n === 1 ? '' : 's'})` : 'Guardar'}</button></div>
      </div>
    </Modal>
  );
}

const USER_FIELDS: FieldDef[] = [
  { name: 'photo', label: 'Foto de perfil', type: 'photo', avatar: 'users', full: true },
  { name: 'fullName', label: 'Nombre completo', required: true }, { name: 'email', label: 'Correo', type: 'email', required: true }, { name: 'username', label: 'Nombre de usuario', help: 'Opcional. Permite iniciar sesión con este nombre en lugar del correo (3–30 caracteres: letras, números, . _ -).' }, { name: 'phone', label: 'Teléfono', type: 'phone' },
  { name: 'roleId', label: 'Rol', type: 'select', required: true, optionsFrom: { endpoint: 'roles', label: (r: any) => r.name } },
  { name: 'password', label: 'Contraseña', type: 'password', help: 'Mínimo 8 caracteres. Al editar, déjela vacía para no cambiarla.' },
];
const ACC: Record<string, [string, string]> = { active: ['ok', 'Activo'], blocked: ['bad', 'Bloqueado'], inactive: ['mute', 'De baja'] };
const accOf = (r: any) => r.status || (r.active ? 'active' : 'inactive');
const STATE_LABEL: Record<string, string> = { online: 'En línea', away: 'En segundo plano', offline: 'Desconectado' };

function UsersTable() {
  const { can, user: me } = useAuth();
  const [rows, setRows] = useState<any[]>([]); const [physios, setPhysios] = useState<any[]>([]);
  const [search, setSearch] = useState(''); const [state, setState] = useState(''); const [kind, setKind] = useState('');
  const [permUser, setPermUser] = useState<any | null>(null);
  const [edit, setEdit] = useState<any | null | undefined>(undefined); const [err, setErr] = useState(''); const [loading, setLoading] = useState(true);
  const pres = usePresence(5_000);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 15_000); return () => clearInterval(t); }, []);
  const load = useCallback(async () => {
    try {
      const [u, p] = await Promise.all([api('/users', { query: { limit: 200 } }), api('/physiotherapists', { query: { limit: 200 } }).catch(() => ({ data: [] }))]);
      setRows(u.data); setPhysios(p.data); setErr('');
    } catch (e: any) { setErr(e.message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const st = useMemo(() => new Map((pres?.users ?? []).map((x) => [x.id, x])), [pres]);
  const physioOf = useMemo(() => new Map(physios.filter((p) => p.userId).map((p) => [p.userId, p])), [physios]);
  const isPatient = (r: any) => /paciente/i.test(r.role?.name ?? '');

  const shown = rows.filter((r) => {
    const q = search.trim().toLowerCase();
    if (q && !`${r.fullName} ${r.email} ${r.username ?? ''}`.toLowerCase().includes(q)) return false;
    if (kind === 'staff' && isPatient(r)) return false;
    if (kind === 'patients' && !isPatient(r)) return false;
    if (state && accOf(r) !== state) return false;
    return true;
  });
  const online = pres?.online ?? 0;

  function who(r: any) {
    if (r.photoAt) return <Avatar kind="users" id={r.id} photoAt={r.photoAt} name={r.fullName} size={42} />;
    const ph = physioOf.get(r.id);
    if (ph?.photoAt) return <Avatar kind="physiotherapists" id={ph.id} photoAt={ph.photoAt} name={r.fullName} size={42} />;
    return <Avatar kind="users" id={r.id} name={r.fullName} size={42} />;
  }
  async function save(data: any) {
    const res = edit?.id ? await api(`/users/${edit.id}`, { method: 'PATCH', body: data }) : await api('/users', { method: 'POST', body: data });
    await load(); return res;
  }

  return (
    <div className="stack">
      <div className="uf-bar">
        <div className="uf-search"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg><input placeholder="Buscar por nombre, correo o usuario…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <Dropdown label="Estado" value={state} onChange={setState} options={[{ value: '', label: 'Todos' }, { value: 'active', label: 'Activo' }, { value: 'blocked', label: 'Bloqueado' }, { value: 'inactive', label: 'De baja' }]} />
        <Dropdown label="Tipo" value={kind} onChange={setKind} options={[{ value: '', label: 'Todos' }, { value: 'patients', label: 'Pacientes' }, { value: 'staff', label: 'Personal' }]} />
        {can('users', 'create') && <button className="btn primary" onClick={() => setEdit(null)}>+ Nuevo usuario</button>}
      </div>
      <div className="muted small"><span className="dot dot--online" /> {online} en línea · {shown.length} de {rows.length} usuarios · se actualiza automáticamente</div>
      <Err msg={err} />
      <div className="table-wrap"><table className="t"><thead><tr><th>Persona</th><th>Cuenta</th><th>Rol</th><th>Actividad</th><th>Estado</th><th /></tr></thead>
        <tbody>
          {loading && <tr><td colSpan={6} className="muted">Cargando…</td></tr>}
          {!loading && shown.length === 0 && <tr><td colSpan={6} className="muted">No hay usuarios con esos filtros.</td></tr>}
          {shown.map((r, i) => {
            const p = st.get(r.id); const s = p?.state ?? 'offline';
            return (
              <tr key={r.id}>
                <td><div className="u-who">{who(r)}<div><b>{r.fullName}</b><small>Usuario #{i + 1}</small></div></div></td>
                <td><div className="u-two"><b>{r.email}</b><small>{r.username ? '@' + r.username : '@sin-usuario'}</small></div></td>
                <td><span className="u-role">{r.role?.name}</span>{(() => { const n = Object.values<any>(r.permissionOverrides ?? {}).reduce((t: number, x: any) => t + Object.keys(x).length, 0); return n ? <small className="u-extra">{n} permiso{n === 1 ? '' : 's'} particular{n === 1 ? '' : 'es'}</small> : null; })()}</td>
                <td><div className="u-two"><span className={'u-state u-state--' + s}><span className={'dot dot--' + (s === 'offline' ? 'off' : s)} />{STATE_LABEL[s]}</span>
                  <small>{s === 'offline' ? (r.lastSeenAt || r.lastLoginAt ? fmtDateTime(r.lastSeenAt ?? r.lastLoginAt) : 'Sin accesos') : `${MODULE_LABELS[p?.page ?? ''] ?? p?.page} · ${ago(p?.since ?? null)}`}</small></div></td>
                <td><div className="u-two"><span><StatusMenu endpoint="users" row={r} field="status" current={accOf(r)} options={ACCOUNT_OPTS} canEdit={can('users', 'edit') && r.id !== me?.id} onDone={load} /></span>
                  <small className={r.failedAttempts > 0 || accOf(r) === 'blocked' ? 'u-fail' : ''}>{accOf(r) === 'blocked' && r.lockedAt ? `Bloqueado tras ${r.failedAttempts} intentos fallidos` : r.failedAttempts > 0 ? `${r.failedAttempts} de 5 intentos fallidos` : 'Sin intentos fallidos'}</small></div></td>
                <td style={{ textAlign: 'right' }}>{can('users', 'edit') && <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn sm" onClick={() => setPermUser(r)}>Permisos</button><button className="btn sm" onClick={() => setEdit(r)}>Editar</button></div>}</td>
              </tr>
            );
          })}
        </tbody></table></div>
      {permUser && <UserPerms user={permUser} onClose={() => setPermUser(null)} onSaved={load} />}
      {edit !== undefined && <FormModal title={edit ? 'Editar usuario' : 'Nuevo usuario'} fields={USER_FIELDS} initial={edit ?? undefined} onSubmit={save} onClose={() => setEdit(undefined)} />}
    </div>
  );
}

export default function UsersPage() {
  const [tab, setTab] = useState('users');
  return (
    <div className="stack">
      <div className="page-head"><div><h1>Usuarios, roles y permisos</h1><p>Quién tiene acceso, quién está en línea y qué puede hacer cada rol</p></div></div>
      <Tabs tabs={[['users', 'Usuarios'], ['roles', 'Roles y permisos']]} value={tab} onChange={setTab} />
      {tab === 'roles' ? <Roles /> : <UsersTable />}
    </div>
  );
}
