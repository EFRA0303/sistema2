--
-- PostgreSQL database dump
--

\restrict d4GhssTNxOv3S051HVouJYqPvbwwQztC4uZ3vyOHd5zImzxeQK3TL9P7fS2csBv

-- Dumped from database version 16.15
-- Dumped by pg_dump version 16.15

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: uuid-ossp; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public;


--
-- Name: EXTENSION "uuid-ossp"; Type: COMMENT; Schema: -; Owner: 
--

COMMENT ON EXTENSION "uuid-ossp" IS 'generate universally unique identifiers (UUIDs)';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: appointments; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.appointments (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "patientId" uuid NOT NULL,
    "treatmentId" uuid,
    "patientTreatmentId" uuid,
    "physiotherapistId" uuid NOT NULL,
    "startsAt" timestamp with time zone NOT NULL,
    "endsAt" timestamp with time zone NOT NULL,
    status character varying DEFAULT 'scheduled'::character varying NOT NULL,
    "rescheduleCount" integer DEFAULT 0 NOT NULL,
    "cancelReason" text,
    notes text
);


ALTER TABLE public.appointments OWNER TO spa;

--
-- Name: assessments; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.assessments (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "patientId" uuid NOT NULL,
    "physiotherapistId" uuid,
    type character varying DEFAULT 'periodic'::character varying NOT NULL,
    "assessedOn" date DEFAULT ('now'::text)::date NOT NULL,
    diagnosis text,
    goals text,
    recommendations text,
    results text,
    "nextReviewDate" date
);


ALTER TABLE public.assessments OWNER TO spa;

--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "userId" uuid,
    "userEmail" character varying,
    action character varying NOT NULL,
    entity character varying,
    "entityId" character varying,
    detail jsonb,
    ip character varying
);


ALTER TABLE public.audit_logs OWNER TO spa;

--
-- Name: body_measurements; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.body_measurements (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "patientId" uuid NOT NULL,
    "measuredOn" date DEFAULT ('now'::text)::date NOT NULL,
    weight numeric(12,2),
    height numeric(12,2),
    bmi numeric(12,2),
    waist numeric(12,2),
    abdomen numeric(12,2),
    hip numeric(12,2),
    arms numeric(12,2),
    legs numeric(12,2),
    extra jsonb DEFAULT '{}'::jsonb NOT NULL,
    notes text
);


ALTER TABLE public.body_measurements OWNER TO spa;

--
-- Name: emergency_contacts; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.emergency_contacts (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "patientId" uuid NOT NULL,
    name character varying NOT NULL,
    relationship character varying,
    phone character varying NOT NULL,
    email character varying
);


ALTER TABLE public.emergency_contacts OWNER TO spa;

--
-- Name: informed_consents; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.informed_consents (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "patientId" uuid NOT NULL,
    "treatmentId" uuid,
    title character varying NOT NULL,
    status character varying DEFAULT 'pending'::character varying NOT NULL,
    "signedAt" timestamp with time zone,
    "documentFileId" uuid,
    notes text
);


ALTER TABLE public.informed_consents OWNER TO spa;

--
-- Name: medical_records; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.medical_records (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "patientId" uuid NOT NULL,
    history text,
    "chronicConditions" text,
    surgeries text,
    allergies text,
    medications text,
    contraindications text,
    "bloodType" character varying,
    observations text
);


ALTER TABLE public.medical_records OWNER TO spa;

--
-- Name: patient_code_seq; Type: SEQUENCE; Schema: public; Owner: spa
--

CREATE SEQUENCE public.patient_code_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.patient_code_seq OWNER TO spa;

--
-- Name: patient_files; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.patient_files (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "patientId" uuid NOT NULL,
    kind character varying DEFAULT 'document'::character varying NOT NULL,
    stage character varying,
    "bodyArea" character varying,
    title character varying NOT NULL,
    "originalName" character varying NOT NULL,
    "storedName" character varying NOT NULL,
    "mimeType" character varying NOT NULL,
    size integer DEFAULT 0 NOT NULL,
    "takenAt" date DEFAULT ('now'::text)::date NOT NULL,
    "patientTreatmentId" uuid,
    notes text,
    "uploadedById" uuid
);


ALTER TABLE public.patient_files OWNER TO spa;

--
-- Name: patient_treatments; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.patient_treatments (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "patientId" uuid NOT NULL,
    "treatmentId" uuid NOT NULL,
    "packageId" uuid,
    "promotionId" uuid,
    "totalSessions" integer NOT NULL,
    "usedSessions" integer DEFAULT 0 NOT NULL,
    status character varying DEFAULT 'active'::character varying NOT NULL,
    "startDate" date DEFAULT ('now'::text)::date NOT NULL,
    "expiresAt" date,
    price numeric(12,2),
    notes text
);


ALTER TABLE public.patient_treatments OWNER TO spa;

--
-- Name: patients; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.patients (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    code character varying NOT NULL,
    "firstName" character varying NOT NULL,
    "lastName" character varying NOT NULL,
    "documentId" character varying,
    "birthDate" date,
    gender character varying,
    phone character varying,
    email character varying,
    address character varying,
    occupation character varying,
    status character varying DEFAULT 'active'::character varying NOT NULL,
    "generalNotes" text,
    "deletedAt" timestamp with time zone
);


ALTER TABLE public.patients OWNER TO spa;

--
-- Name: payments; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.payments (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "saleNoteId" uuid NOT NULL,
    amount numeric(12,2) NOT NULL,
    method character varying DEFAULT 'cash'::character varying NOT NULL,
    type character varying DEFAULT 'partial'::character varying NOT NULL,
    reference character varying,
    "paidAt" timestamp with time zone DEFAULT now() NOT NULL,
    "receivedById" uuid
);


ALTER TABLE public.payments OWNER TO spa;

--
-- Name: physiotherapists; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.physiotherapists (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "userId" uuid,
    "fullName" character varying NOT NULL,
    specialties text[] DEFAULT '{}'::text[] NOT NULL,
    license character varying,
    phone character varying,
    active boolean DEFAULT true NOT NULL,
    "deletedAt" timestamp with time zone
);


ALTER TABLE public.physiotherapists OWNER TO spa;

--
-- Name: product_batches; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.product_batches (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "productId" uuid NOT NULL,
    "lotCode" character varying NOT NULL,
    "expiresAt" date,
    quantity numeric(12,2) DEFAULT '0'::numeric NOT NULL
);


ALTER TABLE public.product_batches OWNER TO spa;

--
-- Name: products; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.products (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    name character varying NOT NULL,
    sku character varying,
    unit character varying DEFAULT 'unidad'::character varying NOT NULL,
    "minStock" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "currentStock" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    active boolean DEFAULT true NOT NULL,
    "deletedAt" timestamp with time zone
);


ALTER TABLE public.products OWNER TO spa;

--
-- Name: promotions; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.promotions (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    name character varying NOT NULL,
    description text,
    "discountPercent" numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "startsOn" date,
    "endsOn" date,
    active boolean DEFAULT true NOT NULL
);


ALTER TABLE public.promotions OWNER TO spa;

--
-- Name: roles; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.roles (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    name character varying NOT NULL,
    description character varying,
    permissions jsonb DEFAULT '{}'::jsonb NOT NULL
);


ALTER TABLE public.roles OWNER TO spa;

--
-- Name: sale_note_seq; Type: SEQUENCE; Schema: public; Owner: spa
--

CREATE SEQUENCE public.sale_note_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.sale_note_seq OWNER TO spa;

--
-- Name: sale_notes; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.sale_notes (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    number character varying NOT NULL,
    "patientId" uuid NOT NULL,
    "soldOn" date DEFAULT ('now'::text)::date NOT NULL,
    concept character varying NOT NULL,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    subtotal numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    discount numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    total numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    paid numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    balance numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    status character varying DEFAULT 'pending'::character varying NOT NULL,
    notes text,
    "cancelReason" text,
    "createdById" uuid
);


ALTER TABLE public.sale_notes OWNER TO spa;

--
-- Name: session_products; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.session_products (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "sessionId" uuid NOT NULL,
    "productId" uuid NOT NULL,
    "batchId" uuid,
    quantity numeric(12,2) NOT NULL
);


ALTER TABLE public.session_products OWNER TO spa;

--
-- Name: sessions; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.sessions (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "patientId" uuid NOT NULL,
    "patientTreatmentId" uuid,
    "treatmentId" uuid NOT NULL,
    "physiotherapistId" uuid NOT NULL,
    "appointmentId" uuid,
    "sessionAt" timestamp with time zone NOT NULL,
    "sessionNumber" integer,
    observations text,
    recommendations text,
    evolution text
);


ALTER TABLE public.sessions OWNER TO spa;

--
-- Name: stock_movements; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.stock_movements (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "productId" uuid NOT NULL,
    "batchId" uuid,
    type character varying NOT NULL,
    quantity numeric(12,2) NOT NULL,
    reason text,
    "sessionId" uuid,
    "userId" uuid
);


ALTER TABLE public.stock_movements OWNER TO spa;

--
-- Name: treatment_packages; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.treatment_packages (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    name character varying NOT NULL,
    description text,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    price numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    "validityDays" integer DEFAULT 90 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    "deletedAt" timestamp with time zone
);


ALTER TABLE public.treatment_packages OWNER TO spa;

--
-- Name: treatments; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.treatments (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    name character varying NOT NULL,
    description text,
    "durationMinutes" integer DEFAULT 45 NOT NULL,
    sessions integer DEFAULT 10 NOT NULL,
    price numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    indications text,
    contraindications text,
    active boolean DEFAULT true NOT NULL,
    "deletedAt" timestamp with time zone
);


ALTER TABLE public.treatments OWNER TO spa;

--
-- Name: users; Type: TABLE; Schema: public; Owner: spa
--

CREATE TABLE public.users (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "createdAt" timestamp with time zone DEFAULT now() NOT NULL,
    "updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    email character varying NOT NULL,
    "passwordHash" character varying NOT NULL,
    "fullName" character varying NOT NULL,
    phone character varying,
    active boolean DEFAULT true NOT NULL,
    "roleId" uuid NOT NULL,
    "lastLoginAt" timestamp with time zone
);


ALTER TABLE public.users OWNER TO spa;

--
-- Data for Name: appointments; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.appointments (id, "createdAt", "updatedAt", "patientId", "treatmentId", "patientTreatmentId", "physiotherapistId", "startsAt", "endsAt", status, "rescheduleCount", "cancelReason", notes) FROM stdin;
89392912-ef09-4eb6-98fa-dcb30d9eaf90	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	e54c794d-240b-473b-8813-981abf4bd2de	22120f59-7ba8-418b-953a-a63c867452ce	ad316511-ee52-40d0-adcd-572bea7b4ab8	2026-11-02 15:00:00-04	2026-11-02 15:50:00-04	confirmed	0	\N	\N
942a84b1-c7f2-49d8-a0e2-333b584e55da	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	c4e6383b-c793-4108-b5d6-76c06ac01b8c	d2220eaf-46cf-4440-b42e-7c00c3d10521	771249b6-4437-45c3-a02a-41f64043d3b0	2026-11-06 16:00:00-04	2026-11-06 17:00:00-04	scheduled	0	\N	\N
49bf5794-cdb4-404f-a8db-de66ab3bb502	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	4d05bb84-4591-48d1-b4da-1a78845726dc	cde12beb-61c0-449c-8eb1-7027773b5bfd	b2ec2387-e7b2-4c02-bf37-66d67abd18c2	ad316511-ee52-40d0-adcd-572bea7b4ab8	2026-11-02 11:00:00-04	2026-11-02 12:00:00-04	scheduled	0	\N	\N
a0efc3c0-8c33-4ec2-9421-08b126d44b06	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	4d05bb84-4591-48d1-b4da-1a78845726dc	cde12beb-61c0-449c-8eb1-7027773b5bfd	b2ec2387-e7b2-4c02-bf37-66d67abd18c2	ad316511-ee52-40d0-adcd-572bea7b4ab8	2026-11-09 11:00:00-04	2026-11-09 12:00:00-04	scheduled	0	\N	\N
ce593aa9-ec20-4234-9815-2f1093453aaa	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	219914e0-0e00-44ab-b722-e8342edcef62	51ff3668-3494-426c-b67e-a0adec0c0e1d	ae939fd4-b48e-4378-9e54-870f16d08d8a	771249b6-4437-45c3-a02a-41f64043d3b0	2026-10-30 17:00:00-04	2026-10-30 17:40:00-04	no_show	0	\N	\N
\.


--
-- Data for Name: assessments; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.assessments (id, "createdAt", "updatedAt", "patientId", "physiotherapistId", type, "assessedOn", diagnosis, goals, recommendations, results, "nextReviewDate") FROM stdin;
81003ca0-96a4-4d49-a48b-af0feced30e0	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	ad316511-ee52-40d0-adcd-572bea7b4ab8	initial	2026-09-13	Adiposidad localizada abdominal grado II, flacidez leve.	Reducir 6 cm de abdomen en 3 meses.	Plan Reductor Abdominal, dieta balanceada y actividad física 3x/semana.	\N	2026-10-13
de492a09-10cb-4dba-8523-7cdc9fa74dd2	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	ad316511-ee52-40d0-adcd-572bea7b4ab8	periodic	2026-10-18	Adiposidad abdominal grado I-II, mejoría de tono.	Mantener ritmo; objetivo -6 cm.	Continuar plan; añadir caminata diaria.	Abdomen -4 cm, peso -3.2 kg.	2026-12-02
e6cee16f-cdbb-4754-96c1-04305f0ac152	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	ad316511-ee52-40d0-adcd-572bea7b4ab8	initial	2026-08-19	Edema residual en miembro inferior izquierdo.	Disminuir edema y mejorar movilidad.	Drenaje linfático 10 sesiones.	\N	\N
897c5ae9-d55f-44b3-81ae-7e9a47a70574	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	4d05bb84-4591-48d1-b4da-1a78845726dc	ad316511-ee52-40d0-adcd-572bea7b4ab8	initial	2026-10-31	Celulitis grado II en glúteos y muslos.	Mejorar textura de la piel antes de diciembre.	Hidrocarboxiterapia 8 sesiones.	\N	2026-11-30
d9d51325-2026-468d-8c09-ce9e7106ba1f	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	219914e0-0e00-44ab-b722-e8342edcef62	771249b6-4437-45c3-a02a-41f64043d3b0	initial	2026-08-14	Retención de líquidos en piernas.	Aliviar pesadez de piernas.	\N	\N	\N
\.


--
-- Data for Name: audit_logs; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.audit_logs (id, "createdAt", "userId", "userEmail", action, entity, "entityId", detail, ip) FROM stdin;
cefd7cac-f8e6-400d-9151-b177b2b26ad9	2026-11-02 08:55:14.605677-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0	admin@spa.test	login	auth	\N	\N	172.23.0.1
2e5024e7-fe67-46cc-a532-f4ba1e4548ff	2026-11-02 08:57:20.613159-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0	admin@spa.test	logout	auth	\N	\N	172.23.0.1
97899982-2b36-48b9-9431-cc52c7d21cf8	2026-11-02 08:57:47.23578-04	eb999b21-e770-4f9a-9b31-3d5b6fd0d1eb	fisio1@spa.test	login	auth	\N	\N	172.23.0.1
72175172-806e-4602-a4b3-ea5834fae2ac	2026-11-02 08:58:28.558879-04	eb999b21-e770-4f9a-9b31-3d5b6fd0d1eb	fisio1@spa.test	logout	auth	\N	\N	172.23.0.1
876ab057-2c74-41d8-b980-c3c09a8f4590	2026-11-02 09:35:48.720955-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0	admin@spa.test	login	auth	\N	\N	172.23.0.1
753848bb-b097-4b36-ba92-6322fafaea5e	2026-11-02 17:30:38.022248-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0	admin@spa.test	view	patients	85887efa-7182-47ca-9122-b747c3c52ee6	{"path": "/patients/85887efa-7182-47ca-9122-b747c3c52ee6/expediente", "method": "GET"}	172.23.0.1
49fe4de8-446d-4c5f-971c-52a70e005e4f	2026-11-02 17:32:21.347385-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0	admin@spa.test	view	patients	679491a6-0cd1-4df5-9e40-f720fe66bf27	{"path": "/patients/679491a6-0cd1-4df5-9e40-f720fe66bf27/expediente", "method": "GET"}	172.23.0.1
3179ee67-401a-4e45-8eea-bb319280f0c7	2026-11-02 17:35:42.006345-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0	admin@spa.test	view	patients	219914e0-0e00-44ab-b722-e8342edcef62	{"path": "/patients/219914e0-0e00-44ab-b722-e8342edcef62/expediente", "method": "GET"}	172.23.0.1
c4996e40-8ea1-4a50-8b75-410561dacce4	2026-11-02 17:36:41.101025-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0	admin@spa.test	login	auth	\N	\N	172.23.0.1
dafb8ad4-78c8-42ae-b70f-0cdeb27a4207	2026-11-02 18:30:54.452147-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0	admin@spa.test	login	auth	\N	\N	172.23.0.1
1d4d89f3-3234-414b-a97c-3c0ec760698f	2026-11-03 09:23:17.708133-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0	admin@spa.test	login	auth	\N	\N	172.23.0.1
0c9d871c-bd1e-4503-b2b5-6742135cf9ef	2026-11-03 09:24:15.465186-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0	admin@spa.test	view	patients	679491a6-0cd1-4df5-9e40-f720fe66bf27	{"path": "/patients/679491a6-0cd1-4df5-9e40-f720fe66bf27/expediente", "method": "GET"}	172.23.0.1
a261f997-14d0-4e97-a669-83a6bf02f1bb	2026-11-03 16:38:16.081586-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0	admin@spa.test	view	patients	679491a6-0cd1-4df5-9e40-f720fe66bf27	{"path": "/patients/679491a6-0cd1-4df5-9e40-f720fe66bf27/expediente", "method": "GET"}	172.23.0.1
c7a89afa-6af9-47b7-89c0-de53f4a7991a	2026-12-02 23:24:07.667161-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0	admin@spa.test	login	auth	\N	\N	172.23.0.1
\.


--
-- Data for Name: body_measurements; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.body_measurements (id, "createdAt", "updatedAt", "patientId", "measuredOn", weight, height, bmi, waist, abdomen, hip, arms, legs, extra, notes) FROM stdin;
6e109400-14eb-4cae-85bb-d2c821eb2da5	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	2026-09-13	71.40	162.00	27.21	82.00	96.00	104.00	29.00	56.00	{"Muslo": 57}	\N
bab3ec75-07ff-4712-8045-31219f010c2b	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	2026-09-28	69.90	162.00	26.63	80.50	94.00	103.50	29.00	55.40	{"Muslo": 56.25}	\N
18984eec-e7a0-4074-ad20-23fbbc4c067e	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	2026-10-13	68.80	162.00	26.22	79.00	92.50	103.00	29.00	54.80	{"Muslo": 55.5}	\N
a4fe1b0a-9ad4-45ca-8cae-b698fb1aec6e	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	2026-10-27	68.20	162.00	25.99	78.00	92.00	102.50	29.00	54.24	{"Muslo": 54.8}	\N
d270edf8-8c50-493b-ab05-f31992ab6839	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	2026-08-19	88.00	175.00	28.73	95.00	99.00	101.00	33.00	59.00	{}	\N
af85c496-de04-4969-ac9a-ab1915092bff	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	2026-10-21	86.50	175.00	28.24	93.00	97.00	100.00	33.00	57.50	{}	\N
ba9ddbc9-f167-497d-81ed-d7cea08b99c7	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	4d05bb84-4591-48d1-b4da-1a78845726dc	2026-10-31	62.00	165.00	22.77	70.00	77.00	98.00	26.00	54.00	{}	\N
\.


--
-- Data for Name: emergency_contacts; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.emergency_contacts (id, "createdAt", "updatedAt", "patientId", name, relationship, phone, email) FROM stdin;
c5fea05f-7c64-4f20-a8e9-6bcc350b1d83	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	Jorge Quispe	Esposo	71230001	\N
60b92cf0-280a-44cd-aa57-343831d2891c	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	Elena Choque	Madre	72211133	\N
859ce8e4-cd68-4e66-a32c-f5e59cf403c2	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	4d05bb84-4591-48d1-b4da-1a78845726dc	Paola Paz	Hermana	78811122	\N
\.


--
-- Data for Name: informed_consents; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.informed_consents (id, "createdAt", "updatedAt", "patientId", "treatmentId", title, status, "signedAt", "documentFileId", notes) FROM stdin;
8c75a07d-eea2-49e1-bd11-5186111861d6	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	e54c794d-240b-473b-8813-981abf4bd2de	Consentimiento Hidrolipoclasia	signed	2026-09-13 09:00:00-04	\N	\N
ccbd8bd6-9f4f-4b25-ab5d-16b019a17afe	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	8a7dc74b-4c55-4e93-8b10-3758047c7d82	Consentimiento Drenaje Linfático	pending	\N	\N	\N
b72ba333-c1d7-49b7-93c2-f83950fe2d58	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	4d05bb84-4591-48d1-b4da-1a78845726dc	cde12beb-61c0-449c-8eb1-7027773b5bfd	Consentimiento Hidrocarboxiterapia	pending	\N	\N	\N
\.


--
-- Data for Name: medical_records; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.medical_records (id, "createdAt", "updatedAt", "patientId", history, "chronicConditions", surgeries, allergies, medications, contraindications, "bloodType", observations) FROM stdin;
0eed69da-8b77-41e6-b59e-d9c0af23d755	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	Dos cesáreas (2016, 2019). Sin enfermedades crónicas.	\N	Cesárea x2	Penicilina	Anticonceptivo oral	Evitar carboxiterapia en zona de cicatriz reciente	O+	\N
29b0bee5-0d30-4708-a762-698e65c34cb2	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	Post-operatorio de rodilla izquierda (2025).	Hipertensión controlada	\N	Ninguna conocida	Losartán 50 mg	Presoterapia solo con autorización médica	A+	\N
3d541fcd-1e56-46a2-890b-ed90ea5f0dc1	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	4d05bb84-4591-48d1-b4da-1a78845726dc	Sin antecedentes relevantes.	\N	\N	Látex	\N	Usar guantes sin látex	\N	\N
\.


--
-- Data for Name: patient_files; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.patient_files (id, "createdAt", "updatedAt", "patientId", kind, stage, "bodyArea", title, "originalName", "storedName", "mimeType", size, "takenAt", "patientTreatmentId", notes, "uploadedById") FROM stdin;
\.


--
-- Data for Name: patient_treatments; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.patient_treatments (id, "createdAt", "updatedAt", "patientId", "treatmentId", "packageId", "promotionId", "totalSessions", "usedSessions", status, "startDate", "expiresAt", price, notes) FROM stdin;
22120f59-7ba8-418b-953a-a63c867452ce	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	e54c794d-240b-473b-8813-981abf4bd2de	540a343e-d4cf-423d-9947-54625f0e00fe	bb966cb8-861c-45da-ae88-00b96b26d96a	6	5	in_progress	2026-09-13	2026-12-12	660.00	\N
b4bc3142-01d7-4263-8c6a-42e0ec2de9b7	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	51ff3668-3494-426c-b67e-a0adec0c0e1d	540a343e-d4cf-423d-9947-54625f0e00fe	bb966cb8-861c-45da-ae88-00b96b26d96a	6	6	finished	2026-09-13	2026-12-12	660.00	\N
d2220eaf-46cf-4440-b42e-7c00c3d10521	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	c4e6383b-c793-4108-b5d6-76c06ac01b8c	540a343e-d4cf-423d-9947-54625f0e00fe	bb966cb8-861c-45da-ae88-00b96b26d96a	6	3	in_progress	2026-09-13	2026-12-12	660.00	\N
3178f3e9-b77b-4011-a02e-b3d3e0f1c2ea	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	8a7dc74b-4c55-4e93-8b10-3758047c7d82	\N	\N	10	10	finished	2026-08-24	2026-11-22	1200.00	\N
b2ec2387-e7b2-4c02-bf37-66d67abd18c2	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	4d05bb84-4591-48d1-b4da-1a78845726dc	cde12beb-61c0-449c-8eb1-7027773b5bfd	\N	bb966cb8-861c-45da-ae88-00b96b26d96a	8	0	active	2026-10-31	2027-01-29	1296.00	\N
ae939fd4-b48e-4378-9e54-870f16d08d8a	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	219914e0-0e00-44ab-b722-e8342edcef62	51ff3668-3494-426c-b67e-a0adec0c0e1d	\N	\N	10	6	in_progress	2026-08-11	2026-11-09	1000.00	\N
\.


--
-- Data for Name: patients; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.patients (id, "createdAt", "updatedAt", code, "firstName", "lastName", "documentId", "birthDate", gender, phone, email, address, occupation, status, "generalNotes", "deletedAt") FROM stdin;
679491a6-0cd1-4df5-9e40-f720fe66bf27	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	PAC-000001	María Fernanda	Quispe Mamani	6543210 LP	1991-04-12	F	71234567	maria.quispe@example.com	Calle 21 de Calacoto #345, La Paz	Contadora	active	Prefiere citas por la tarde.	\N
85887efa-7182-47ca-9122-b747c3c52ee6	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	PAC-000002	Luis Alberto	Condori Choque	4789012 LP	1984-09-30	M	76543210	luis.condori@example.com	Av. Busch #1020, La Paz	Ingeniero	followup	\N	\N
4d05bb84-4591-48d1-b4da-1a78845726dc	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	PAC-000003	Andrea	Villarroel Paz	8123456 LP	1996-01-22	F	78899001	andrea.villarroel@example.com	Zona Sur, Calle 8 #12	Diseñadora	active	\N	\N
219914e0-0e00-44ab-b722-e8342edcef62	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	PAC-000004	Jorge	Mamani Flores	5566778 LP	1979-06-05	M	70707070	\N	\N	\N	active	\N	\N
390c14f9-4257-4e7f-922a-a1e577b55740	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	PAC-000005	Rosa	Choque Apaza	3344556 LP	1968-11-18	F	72020202	\N	\N	\N	inactive	Inactiva desde hace 6 meses.	\N
\.


--
-- Data for Name: payments; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.payments (id, "createdAt", "updatedAt", "saleNoteId", amount, method, type, reference, "paidAt", "receivedById") FROM stdin;
0672821b-c169-4920-85d7-d5dab067fe05	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	ebd4eed9-bbd9-48ca-9bba-5a04f03bcb55	500.00	cash	partial	\N	2026-11-02 08:51:20.046507-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
96cc78ad-f9c6-401e-ad01-c2fea6284441	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	2a11f24a-8288-46a0-9bd8-0ca42bf37cb5	300.00	qr	advance	\N	2026-11-02 08:51:20.046507-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
5cbb8832-bfe8-45e5-9cf4-1a0df1e900f1	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	ebd4eed9-bbd9-48ca-9bba-5a04f03bcb55	1000.00	transfer	advance	TRX-88231	2026-09-23 08:51:20.046507-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
97b1ccb3-7007-46ab-b838-0e85b05a4613	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	9ad7bd3f-841a-4db6-832f-f0c2e24b2f6d	1200.00	card	full	\N	2026-08-24 08:51:20.046507-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
85909381-c93c-4a60-b21e-dd43870cacd0	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	84b59c57-6545-45b4-b243-5d4ad285947d	600.00	cash	advance	\N	2026-08-14 08:51:20.046507-04	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
\.


--
-- Data for Name: physiotherapists; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.physiotherapists (id, "createdAt", "updatedAt", "userId", "fullName", specialties, license, phone, active, "deletedAt") FROM stdin;
ad316511-ee52-40d0-adcd-572bea7b4ab8	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	eb999b21-e770-4f9a-9b31-3d5b6fd0d1eb	Lic. Carla Mendoza	{Hidrocarboxiterapia,Carboxiterapia,"Drenaje Linfático"}	FT-1021	70011122	t	\N
771249b6-4437-45c3-a02a-41f64043d3b0	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	950ee36d-6a5d-4108-9356-d004eab5b5b3	Lic. Andrés Rojas	{Maderoterapia,Presoterapia,"Electroporador Estético",Hidrolipoclasia}	FT-1187	70033344	t	\N
\.


--
-- Data for Name: product_batches; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.product_batches (id, "createdAt", "updatedAt", "productId", "lotCode", "expiresAt", quantity) FROM stdin;
95de9b4a-f32b-4a75-86a3-4ce15e6ef55e	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	75acdf06-03c0-4c06-a25f-53cb34f4f777	CO2-L1	2027-12-07	120.00
cba8aec2-2a9b-455e-b6e6-dfe8cd9047f5	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	ec4c1db6-5d57-4ac6-a966-06b3558fd101	GEL-L1	2027-08-29	10.00
b3689c2c-b054-431f-9f6e-c83bfd492210	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	fa784b58-f07d-4556-8189-7b5c044b0e10	ACE-L1	2027-07-10	3.00
24d350ec-4a5d-4e2e-88e4-9eb3263a2415	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	d98e8647-35c8-4c16-8774-0878fbedcb72	LIP-L1	2026-11-22	25.00
d2298d7e-d674-44db-b9f2-72b49e6b9694	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	d98e8647-35c8-4c16-8774-0878fbedcb72	LIP-L2	2027-12-07	40.00
e53b8bb8-da00-48c0-8995-d6b28aadcf5e	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	ed1c8c24-3cee-4a88-90a7-bc4e276c24c3	DRE-OLD	2026-10-23	5.00
3f92297a-a841-4701-9a1a-5183afba50b1	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	ed1c8c24-3cee-4a88-90a7-bc4e276c24c3	DRE-L2	2027-05-21	30.00
69fb571e-3d17-451d-9cb4-72d13d501c2b	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	e288fd36-8825-4c73-8a64-4bd1dca74f63	GUA-L1	2028-03-16	300.00
\.


--
-- Data for Name: products; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.products (id, "createdAt", "updatedAt", name, sku, unit, "minStock", "currentStock", active, "deletedAt") FROM stdin;
75acdf06-03c0-4c06-a25f-53cb34f4f777	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Gas CO2 medicinal	CO2-MED	litro	20.00	120.00	t	\N
ec4c1db6-5d57-4ac6-a966-06b3558fd101	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Gel conductor	GEL-001	frasco	3.00	10.00	t	\N
fa784b58-f07d-4556-8189-7b5c044b0e10	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Aceite de maderoterapia	ACE-001	frasco	4.00	3.00	t	\N
d98e8647-35c8-4c16-8774-0878fbedcb72	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Solución lipolítica	LIP-001	ampolla	10.00	65.00	t	\N
ed1c8c24-3cee-4a88-90a7-bc4e276c24c3	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Ampolla drenante	DRE-001	ampolla	10.00	35.00	t	\N
e288fd36-8825-4c73-8a64-4bd1dca74f63	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Guantes descartables	GUA-001	par	50.00	300.00	t	\N
\.


--
-- Data for Name: promotions; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.promotions (id, "createdAt", "updatedAt", name, description, "discountPercent", "startsOn", "endsOn", active) FROM stdin;
bb966cb8-861c-45da-ae88-00b96b26d96a	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Promo Primavera 10%	10% de descuento en paquetes	10.00	2026-10-13	2026-12-12	t
015e4449-014c-49c1-9e76-745c30ac7d38	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Black Friday 20%	\N	20.00	2026-11-27	2026-12-02	t
\.


--
-- Data for Name: roles; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.roles (id, "createdAt", "updatedAt", name, description, permissions) FROM stdin;
4752fcae-fbd7-4b77-976f-47849176834b	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Administrador	Acceso total	{"audit": ["view", "create", "edit", "delete", "authorize"], "files": ["view", "create", "edit", "delete", "authorize"], "sales": ["view", "create", "edit", "delete", "authorize"], "users": ["view", "create", "edit", "delete", "authorize"], "catalog": ["view", "create", "edit", "delete", "authorize"], "reports": ["view", "create", "edit", "delete", "authorize"], "consents": ["view", "create", "edit", "delete", "authorize"], "patients": ["view", "create", "edit", "delete", "authorize"], "sessions": ["view", "create", "edit", "delete", "authorize"], "dashboard": ["view", "create", "edit", "delete", "authorize"], "inventory": ["view", "create", "edit", "delete", "authorize"], "assessments": ["view", "create", "edit", "delete", "authorize"], "appointments": ["view", "create", "edit", "delete", "authorize"], "measurements": ["view", "create", "edit", "delete", "authorize"], "physiotherapists": ["view", "create", "edit", "delete", "authorize"], "patient-treatments": ["view", "create", "edit", "delete", "authorize"]}
5403bfc3-4aa0-448b-b58b-9ebe6072214a	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Gerente	Gestión completa, sin eliminar usuarios	{"audit": ["view"], "files": ["view", "create", "edit", "delete", "authorize"], "sales": ["view", "create", "edit", "delete", "authorize"], "users": ["view", "create", "edit"], "catalog": ["view", "create", "edit", "delete", "authorize"], "reports": ["view", "create", "edit", "delete", "authorize"], "consents": ["view", "create", "edit", "delete", "authorize"], "patients": ["view", "create", "edit", "delete", "authorize"], "sessions": ["view", "create", "edit", "delete", "authorize"], "dashboard": ["view", "create", "edit", "delete", "authorize"], "inventory": ["view", "create", "edit", "delete", "authorize"], "assessments": ["view", "create", "edit", "delete", "authorize"], "appointments": ["view", "create", "edit", "delete", "authorize"], "measurements": ["view", "create", "edit", "delete", "authorize"], "physiotherapists": ["view", "create", "edit", "delete", "authorize"], "patient-treatments": ["view", "create", "edit", "delete", "authorize"]}
9cd16bca-d6ba-4faa-8798-7c5777331091	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Recepcionista	Pacientes, citas y cobros	{"files": ["view", "create"], "sales": ["view", "create", "edit"], "catalog": ["view"], "consents": ["view", "create", "edit"], "patients": ["view", "create", "edit"], "sessions": ["view"], "dashboard": ["view"], "assessments": ["view"], "appointments": ["view", "create", "edit"], "measurements": ["view"], "physiotherapists": ["view"], "patient-treatments": ["view", "create", "edit"]}
3c5b87a0-0801-4256-adf4-8e95d8b60635	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Fisioterapeuta	Atención clínica del paciente	{"files": ["view", "create", "edit"], "catalog": ["view"], "consents": ["view", "create", "edit"], "patients": ["view", "edit"], "sessions": ["view", "create", "edit"], "dashboard": ["view"], "inventory": ["view"], "assessments": ["view", "create", "edit"], "appointments": ["view", "edit"], "measurements": ["view", "create", "edit"], "physiotherapists": ["view"], "patient-treatments": ["view", "edit"]}
5a52d8fd-f809-41c2-805b-f821dd250060	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Auxiliar	Apoyo en sala: medidas, sesiones e inventario	{"files": ["view", "create"], "catalog": ["view"], "consents": ["view"], "patients": ["view"], "sessions": ["view", "create"], "dashboard": ["view"], "inventory": ["view", "create"], "assessments": ["view"], "appointments": ["view"], "measurements": ["view", "create"], "patient-treatments": ["view"]}
04028e08-6b7a-44a7-85b8-69a6c779ce52	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Contabilidad	Notas de venta, cobros y reportes	{"sales": ["view", "create", "edit", "authorize"], "catalog": ["view"], "reports": ["view"], "patients": ["view"], "dashboard": ["view"], "patient-treatments": ["view"]}
\.


--
-- Data for Name: sale_notes; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.sale_notes (id, "createdAt", "updatedAt", number, "patientId", "soldOn", concept, items, subtotal, discount, total, paid, balance, status, notes, "cancelReason", "createdById") FROM stdin;
2a11f24a-8288-46a0-9bd8-0ca42bf37cb5	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	NV-000003	4d05bb84-4591-48d1-b4da-1a78845726dc	2026-11-02	Hidrocarboxiterapia (8 sesiones) · Promo: Promo Primavera 10%	[{"quantity": 1, "unitPrice": 1440, "description": "Hidrocarboxiterapia x8"}]	1440.00	144.00	1296.00	300.00	996.00	partial	\N	\N	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
ebd4eed9-bbd9-48ca-9bba-5a04f03bcb55	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	NV-000001	679491a6-0cd1-4df5-9e40-f720fe66bf27	2026-09-13	Paquete: Reductor Abdominal · Promo: Promo Primavera 10%	[{"quantity": 1, "unitPrice": 2200, "description": "Paquete Reductor Abdominal"}]	2200.00	220.00	1980.00	1500.00	480.00	partial	\N	\N	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
9ad7bd3f-841a-4db6-832f-f0c2e24b2f6d	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	NV-000002	85887efa-7182-47ca-9122-b747c3c52ee6	2026-08-24	Drenaje Linfático (10 sesiones)	[{"quantity": 1, "unitPrice": 1200, "description": "Drenaje Linfático x10"}]	1200.00	0.00	1200.00	1200.00	0.00	paid	\N	\N	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
84b59c57-6545-45b4-b243-5d4ad285947d	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	NV-000004	219914e0-0e00-44ab-b722-e8342edcef62	2026-08-11	Presoterapia (10 sesiones)	[{"quantity": 1, "unitPrice": 1000, "description": "Presoterapia x10"}]	1000.00	0.00	1000.00	600.00	400.00	partial	\N	\N	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
\.


--
-- Data for Name: session_products; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.session_products (id, "createdAt", "updatedAt", "sessionId", "productId", "batchId", quantity) FROM stdin;
\.


--
-- Data for Name: sessions; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.sessions (id, "createdAt", "updatedAt", "patientId", "patientTreatmentId", "treatmentId", "physiotherapistId", "appointmentId", "sessionAt", "sessionNumber", observations, recommendations, evolution) FROM stdin;
053971a3-1572-47c2-8a23-7bb5af1711bd	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	22120f59-7ba8-418b-953a-a63c867452ce	e54c794d-240b-473b-8813-981abf4bd2de	ad316511-ee52-40d0-adcd-572bea7b4ab8	\N	2026-09-15 10:00:00-04	1	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Piel más firme, leve disminución de volumen.
52d12eb1-9323-4b41-b77e-22b054455877	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	22120f59-7ba8-418b-953a-a63c867452ce	e54c794d-240b-473b-8813-981abf4bd2de	ad316511-ee52-40d0-adcd-572bea7b4ab8	\N	2026-09-22 11:00:00-04	2	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Menor retención de líquidos referida por la paciente.
0a76fc32-03f6-46ea-a8f9-3f0dd27b620d	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	22120f59-7ba8-418b-953a-a63c867452ce	e54c794d-240b-473b-8813-981abf4bd2de	ad316511-ee52-40d0-adcd-572bea7b4ab8	\N	2026-09-29 12:00:00-04	3	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Mejora visible en la textura de la piel.
278d6c73-1e66-4444-8ce5-45f34444c167	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	22120f59-7ba8-418b-953a-a63c867452ce	e54c794d-240b-473b-8813-981abf4bd2de	ad316511-ee52-40d0-adcd-572bea7b4ab8	\N	2026-10-06 13:00:00-04	4	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Reducción de medidas respecto a la valoración previa.
bd6b9b1a-0133-4c99-a784-67191c991771	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	22120f59-7ba8-418b-953a-a63c867452ce	e54c794d-240b-473b-8813-981abf4bd2de	ad316511-ee52-40d0-adcd-572bea7b4ab8	\N	2026-10-13 14:00:00-04	5	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Piel más firme, leve disminución de volumen.
2b05936d-5d2e-4d05-a2b9-c21dde71921f	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	b4bc3142-01d7-4263-8c6a-42e0ec2de9b7	51ff3668-3494-426c-b67e-a0adec0c0e1d	771249b6-4437-45c3-a02a-41f64043d3b0	\N	2026-09-16 10:00:00-04	1	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Piel más firme, leve disminución de volumen.
817af315-db95-40af-9502-230d758c987f	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	b4bc3142-01d7-4263-8c6a-42e0ec2de9b7	51ff3668-3494-426c-b67e-a0adec0c0e1d	771249b6-4437-45c3-a02a-41f64043d3b0	\N	2026-09-23 11:00:00-04	2	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Menor retención de líquidos referida por la paciente.
683c943e-9b34-4a5d-bb04-0afa1692cb4d	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	b4bc3142-01d7-4263-8c6a-42e0ec2de9b7	51ff3668-3494-426c-b67e-a0adec0c0e1d	771249b6-4437-45c3-a02a-41f64043d3b0	\N	2026-09-30 12:00:00-04	3	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Mejora visible en la textura de la piel.
69c44c53-9e0f-4667-a042-c8580e02f913	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	b4bc3142-01d7-4263-8c6a-42e0ec2de9b7	51ff3668-3494-426c-b67e-a0adec0c0e1d	771249b6-4437-45c3-a02a-41f64043d3b0	\N	2026-10-07 13:00:00-04	4	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Reducción de medidas respecto a la valoración previa.
4e227877-02e3-4495-bfff-58ceae952c3b	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	b4bc3142-01d7-4263-8c6a-42e0ec2de9b7	51ff3668-3494-426c-b67e-a0adec0c0e1d	771249b6-4437-45c3-a02a-41f64043d3b0	\N	2026-10-14 14:00:00-04	5	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Piel más firme, leve disminución de volumen.
d6ab3a17-8c41-4691-803a-7d7ecf9b2edd	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	b4bc3142-01d7-4263-8c6a-42e0ec2de9b7	51ff3668-3494-426c-b67e-a0adec0c0e1d	771249b6-4437-45c3-a02a-41f64043d3b0	\N	2026-10-21 10:00:00-04	6	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Menor retención de líquidos referida por la paciente.
ce9627bf-747c-410b-95d2-c4fa98e0224f	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	d2220eaf-46cf-4440-b42e-7c00c3d10521	c4e6383b-c793-4108-b5d6-76c06ac01b8c	771249b6-4437-45c3-a02a-41f64043d3b0	\N	2026-09-17 10:00:00-04	1	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Piel más firme, leve disminución de volumen.
34f29f39-fcc1-47e8-89b3-56a4da66fad4	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	d2220eaf-46cf-4440-b42e-7c00c3d10521	c4e6383b-c793-4108-b5d6-76c06ac01b8c	771249b6-4437-45c3-a02a-41f64043d3b0	\N	2026-09-24 11:00:00-04	2	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Menor retención de líquidos referida por la paciente.
7141a749-2a54-45a6-956c-6be28b2827a7	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	679491a6-0cd1-4df5-9e40-f720fe66bf27	d2220eaf-46cf-4440-b42e-7c00c3d10521	c4e6383b-c793-4108-b5d6-76c06ac01b8c	771249b6-4437-45c3-a02a-41f64043d3b0	\N	2026-10-01 12:00:00-04	3	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Mejora visible en la textura de la piel.
f3e37c1d-08c9-4bdd-af76-5ef524c00343	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	3178f3e9-b77b-4011-a02e-b3d3e0f1c2ea	8a7dc74b-4c55-4e93-8b10-3758047c7d82	ad316511-ee52-40d0-adcd-572bea7b4ab8	\N	2026-08-26 10:00:00-04	1	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Piel más firme, leve disminución de volumen.
efe3b2d1-4051-48ea-a3b1-442891f9dbe9	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	3178f3e9-b77b-4011-a02e-b3d3e0f1c2ea	8a7dc74b-4c55-4e93-8b10-3758047c7d82	ad316511-ee52-40d0-adcd-572bea7b4ab8	\N	2026-09-02 11:00:00-04	2	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Menor retención de líquidos referida por la paciente.
adfbf168-9117-467f-afa8-85ffcb06fa93	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	3178f3e9-b77b-4011-a02e-b3d3e0f1c2ea	8a7dc74b-4c55-4e93-8b10-3758047c7d82	ad316511-ee52-40d0-adcd-572bea7b4ab8	\N	2026-09-09 12:00:00-04	3	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Mejora visible en la textura de la piel.
67fc4331-e234-46bf-ad8d-791e3f8cc40a	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	3178f3e9-b77b-4011-a02e-b3d3e0f1c2ea	8a7dc74b-4c55-4e93-8b10-3758047c7d82	ad316511-ee52-40d0-adcd-572bea7b4ab8	\N	2026-09-16 13:00:00-04	4	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Reducción de medidas respecto a la valoración previa.
bf295270-9883-4c97-bff7-00c0292c47ad	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	3178f3e9-b77b-4011-a02e-b3d3e0f1c2ea	8a7dc74b-4c55-4e93-8b10-3758047c7d82	ad316511-ee52-40d0-adcd-572bea7b4ab8	\N	2026-09-23 14:00:00-04	5	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Piel más firme, leve disminución de volumen.
753db418-6af8-411b-b135-cfa5f151a88b	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	3178f3e9-b77b-4011-a02e-b3d3e0f1c2ea	8a7dc74b-4c55-4e93-8b10-3758047c7d82	ad316511-ee52-40d0-adcd-572bea7b4ab8	\N	2026-09-30 10:00:00-04	6	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Menor retención de líquidos referida por la paciente.
50f8010a-d9ed-4de5-9a8c-05f53ad73032	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	3178f3e9-b77b-4011-a02e-b3d3e0f1c2ea	8a7dc74b-4c55-4e93-8b10-3758047c7d82	ad316511-ee52-40d0-adcd-572bea7b4ab8	\N	2026-10-07 11:00:00-04	7	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Mejora visible en la textura de la piel.
fb7492a6-8bab-454a-b234-95370cbba234	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	3178f3e9-b77b-4011-a02e-b3d3e0f1c2ea	8a7dc74b-4c55-4e93-8b10-3758047c7d82	ad316511-ee52-40d0-adcd-572bea7b4ab8	\N	2026-10-14 12:00:00-04	8	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Reducción de medidas respecto a la valoración previa.
579275b9-a07b-41aa-875a-803c8b7161eb	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	3178f3e9-b77b-4011-a02e-b3d3e0f1c2ea	8a7dc74b-4c55-4e93-8b10-3758047c7d82	ad316511-ee52-40d0-adcd-572bea7b4ab8	\N	2026-10-21 13:00:00-04	9	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Piel más firme, leve disminución de volumen.
6cc1a3c1-5fb1-40ca-bd22-a350976e538b	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	85887efa-7182-47ca-9122-b747c3c52ee6	3178f3e9-b77b-4011-a02e-b3d3e0f1c2ea	8a7dc74b-4c55-4e93-8b10-3758047c7d82	ad316511-ee52-40d0-adcd-572bea7b4ab8	\N	2026-10-28 14:00:00-04	10	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Menor retención de líquidos referida por la paciente.
92f2b12b-4e1d-4eec-8d7a-bc6986ba069f	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	219914e0-0e00-44ab-b722-e8342edcef62	ae939fd4-b48e-4378-9e54-870f16d08d8a	51ff3668-3494-426c-b67e-a0adec0c0e1d	771249b6-4437-45c3-a02a-41f64043d3b0	\N	2026-08-12 10:00:00-04	1	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Piel más firme, leve disminución de volumen.
91e9ded0-cd97-4d2b-9092-460c92340694	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	219914e0-0e00-44ab-b722-e8342edcef62	ae939fd4-b48e-4378-9e54-870f16d08d8a	51ff3668-3494-426c-b67e-a0adec0c0e1d	771249b6-4437-45c3-a02a-41f64043d3b0	\N	2026-08-19 11:00:00-04	2	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Menor retención de líquidos referida por la paciente.
1e6e00ee-9a9a-47ea-ab94-57ea254c34ce	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	219914e0-0e00-44ab-b722-e8342edcef62	ae939fd4-b48e-4378-9e54-870f16d08d8a	51ff3668-3494-426c-b67e-a0adec0c0e1d	771249b6-4437-45c3-a02a-41f64043d3b0	\N	2026-08-26 12:00:00-04	3	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Mejora visible en la textura de la piel.
f8c8cc70-146e-495f-ab39-7ad42e72410b	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	219914e0-0e00-44ab-b722-e8342edcef62	ae939fd4-b48e-4378-9e54-870f16d08d8a	51ff3668-3494-426c-b67e-a0adec0c0e1d	771249b6-4437-45c3-a02a-41f64043d3b0	\N	2026-09-02 13:00:00-04	4	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Reducción de medidas respecto a la valoración previa.
beafdff8-4f98-4758-a2e7-2828145fcd66	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	219914e0-0e00-44ab-b722-e8342edcef62	ae939fd4-b48e-4378-9e54-870f16d08d8a	51ff3668-3494-426c-b67e-a0adec0c0e1d	771249b6-4437-45c3-a02a-41f64043d3b0	\N	2026-09-09 14:00:00-04	5	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Piel más firme, leve disminución de volumen.
4ddb27db-52df-4391-add2-00c3f5a058ea	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	219914e0-0e00-44ab-b722-e8342edcef62	ae939fd4-b48e-4378-9e54-870f16d08d8a	51ff3668-3494-426c-b67e-a0adec0c0e1d	771249b6-4437-45c3-a02a-41f64043d3b0	\N	2026-09-16 10:00:00-04	6	Sesión sin complicaciones. Paciente tolera bien el tratamiento.	Hidratación abundante (2 L/día) y evitar sol directo 24 h.	Menor retención de líquidos referida por la paciente.
\.


--
-- Data for Name: stock_movements; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.stock_movements (id, "createdAt", "updatedAt", "productId", "batchId", type, quantity, reason, "sessionId", "userId") FROM stdin;
cdcf3a01-c907-473f-9ebe-da5bd97230e8	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	75acdf06-03c0-4c06-a25f-53cb34f4f777	95de9b4a-f32b-4a75-86a3-4ce15e6ef55e	in	120.00	Stock inicial	\N	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
144b2ab8-9321-4947-9a9a-8f26ba351742	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	ec4c1db6-5d57-4ac6-a966-06b3558fd101	cba8aec2-2a9b-455e-b6e6-dfe8cd9047f5	in	10.00	Stock inicial	\N	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
76a79d16-dfcd-4001-89a5-b0d5c72c342f	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	fa784b58-f07d-4556-8189-7b5c044b0e10	b3689c2c-b054-431f-9f6e-c83bfd492210	in	3.00	Stock inicial	\N	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
39bd92c7-73db-4929-89ec-cd2573f7ff7c	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	d98e8647-35c8-4c16-8774-0878fbedcb72	24d350ec-4a5d-4e2e-88e4-9eb3263a2415	in	25.00	Stock inicial	\N	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
7b5ea6d3-896c-4362-8513-d7cb0b4a6de4	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	d98e8647-35c8-4c16-8774-0878fbedcb72	d2298d7e-d674-44db-b9f2-72b49e6b9694	in	40.00	Stock inicial	\N	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
21d19175-9a68-424d-b35f-c3123f067182	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	ed1c8c24-3cee-4a88-90a7-bc4e276c24c3	e53b8bb8-da00-48c0-8995-d6b28aadcf5e	in	5.00	Stock inicial	\N	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
33563020-7ad2-4b48-9948-489d69a5de9a	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	ed1c8c24-3cee-4a88-90a7-bc4e276c24c3	3f92297a-a841-4701-9a1a-5183afba50b1	in	30.00	Stock inicial	\N	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
5b443d74-ea0c-46ff-bd5f-6368d57f8c5a	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	e288fd36-8825-4c73-8a64-4bd1dca74f63	69fb571e-3d17-451d-9cb4-72d13d501c2b	in	300.00	Stock inicial	\N	c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0
\.


--
-- Data for Name: treatment_packages; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.treatment_packages (id, "createdAt", "updatedAt", name, description, items, price, "validityDays", active, "deletedAt") FROM stdin;
540a343e-d4cf-423d-9947-54625f0e00fe	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Reductor Abdominal	Plan integral de reducción de abdomen	[{"sessions": 6, "treatmentId": "e54c794d-240b-473b-8813-981abf4bd2de"}, {"sessions": 6, "treatmentId": "51ff3668-3494-426c-b67e-a0adec0c0e1d"}, {"sessions": 6, "treatmentId": "c4e6383b-c793-4108-b5d6-76c06ac01b8c"}]	2200.00	90	t	\N
8103b26d-3db0-4af0-adbc-54b2ad9e325e	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Piernas Livianas	Circulación, celulitis y retención	[{"sessions": 10, "treatmentId": "51ff3668-3494-426c-b67e-a0adec0c0e1d"}, {"sessions": 10, "treatmentId": "8a7dc74b-4c55-4e93-8b10-3758047c7d82"}, {"sessions": 6, "treatmentId": "0ed98c5d-9282-4688-9b3c-e7f605f504d1"}]	2500.00	90	t	\N
\.


--
-- Data for Name: treatments; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.treatments (id, "createdAt", "updatedAt", name, description, "durationMinutes", sessions, price, indications, contraindications, active, "deletedAt") FROM stdin;
cde12beb-61c0-449c-8eb1-7027773b5bfd	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Hidrocarboxiterapia	Flacidez, celulitis y mejora de la circulación	60	8	180.00	Flacidez, celulitis y mejora de la circulación	Embarazo, epilepsia, insuficiencia renal o respiratoria severa	t	\N
51ff3668-3494-426c-b67e-a0adec0c0e1d	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Presoterapia	Retención de líquidos, piernas cansadas, edema	40	10	100.00	Retención de líquidos, piernas cansadas, edema	Trombosis venosa, infecciones agudas, embarazo	t	\N
0ed98c5d-9282-4688-9b3c-e7f605f504d1	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Carboxiterapia	Celulitis, estrías, grasa localizada	45	8	150.00	Celulitis, estrías, grasa localizada	Embarazo, hipertensión no controlada, anticoagulantes	t	\N
e54c794d-240b-473b-8813-981abf4bd2de	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Hidrolipoclasia	Reducción de grasa localizada abdominal	50	6	220.00	Reducción de grasa localizada abdominal	Embarazo, problemas hepáticos o renales, alergia a la solución	t	\N
ab945faa-db72-4b57-8322-bbac5df3a36e	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Electroporador Estético	Rejuvenecimiento, hidratación profunda, manchas	45	6	170.00	Rejuvenecimiento, hidratación profunda, manchas	Marcapasos, embarazo, lesiones cutáneas activas	t	\N
c4e6383b-c793-4108-b5d6-76c06ac01b8c	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Maderoterapia	Modelado corporal, reducción de medidas, celulitis	60	10	130.00	Modelado corporal, reducción de medidas, celulitis	Várices severas, fracturas recientes, embarazo	t	\N
8a7dc74b-4c55-4e93-8b10-3758047c7d82	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	Drenaje Linfático	Edema, post-operatorio, retención de líquidos	60	10	120.00	Edema, post-operatorio, retención de líquidos	Infecciones agudas, insuficiencia cardiaca, trombosis	t	\N
\.


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: spa
--

COPY public.users (id, "createdAt", "updatedAt", email, "passwordHash", "fullName", phone, active, "roleId", "lastLoginAt") FROM stdin;
49e67102-abf0-4528-862e-caff76496b24	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	gerente@spa.test	$2a$10$sy2X8Z6ogMzOdUSCmqtrseW89zuMOB.UPs7zfB.qdjozxMBOlepcO	Gabriela Gerente	\N	t	5403bfc3-4aa0-448b-b58b-9ebe6072214a	\N
9ef3b10a-4ea6-4204-84f7-56a9dce9479e	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	recepcion@spa.test	$2a$10$LMv6AoUh40oT8O.MpKcJVO/zjg9Aw2fx8xn5x54n0cLDgcWwbPVg2	Rosa Recepción	\N	t	9cd16bca-d6ba-4faa-8798-7c5777331091	\N
950ee36d-6a5d-4108-9356-d004eab5b5b3	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	fisio2@spa.test	$2a$10$eQdJtWC5KIosXXTMBYE7Zu/UzT3YkDMQvLGvwoUNwEau1H9ODoPxa	Lic. Andrés Rojas	\N	t	3c5b87a0-0801-4256-adf4-8e95d8b60635	\N
34959a36-4c48-4b79-abca-c00fb4d4bdf4	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	auxiliar@spa.test	$2a$10$n1MKZUuUeCwLsCbDIC/UK.aNXXNnZZW/6dvE0hAlFGqATWY4070yC	Alicia Auxiliar	\N	t	5a52d8fd-f809-41c2-805b-f821dd250060	\N
e31bbe00-3c82-47ff-851c-986475bdc3ee	2026-11-02 08:51:20.046507-04	2026-11-02 08:51:20.046507-04	contabilidad@spa.test	$2a$10$cjSHcxqtIb2Jzm41g.1M.Oe62kwuUWWSa3lOY4POBEQnGyZ5qtR5S	Camilo Contabilidad	\N	t	04028e08-6b7a-44a7-85b8-69a6c779ce52	\N
eb999b21-e770-4f9a-9b31-3d5b6fd0d1eb	2026-11-02 08:51:20.046507-04	2026-11-02 08:57:47.227094-04	fisio1@spa.test	$2a$10$QOjFOvQO3xOcFVdr3fKUo.XdQ7B49/WACqI4TCrvqZ2D7Fr2nuPdS	Lic. Carla Mendoza	\N	t	3c5b87a0-0801-4256-adf4-8e95d8b60635	2026-11-02 08:57:47.225-04
c62c46a2-5373-4cf1-b9ec-0ee31b34d4c0	2026-11-02 08:51:20.046507-04	2026-12-02 23:24:07.648151-04	admin@spa.test	$2a$10$CmtuvF8eEXeeTAaBygcwTOsFf/Fjr3Rh78DMGEdOF1VmFSNWSBqzS	Administrador del Sistema	\N	t	4752fcae-fbd7-4b77-976f-47849176834b	2026-12-02 23:24:07.637-04
\.


--
-- Name: patient_code_seq; Type: SEQUENCE SET; Schema: public; Owner: spa
--

SELECT pg_catalog.setval('public.patient_code_seq', 5, true);


--
-- Name: sale_note_seq; Type: SEQUENCE SET; Schema: public; Owner: spa
--

SELECT pg_catalog.setval('public.sale_note_seq', 4, true);


--
-- Name: informed_consents PK_07475e74d419831ddc883676e35; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.informed_consents
    ADD CONSTRAINT "PK_07475e74d419831ddc883676e35" PRIMARY KEY (id);


--
-- Name: products PK_0806c755e0aca124e67c0cf6d7d; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT "PK_0806c755e0aca124e67c0cf6d7d" PRIMARY KEY (id);


--
-- Name: treatments PK_133f26d52c70b9fa3c2dbb3c89e; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.treatments
    ADD CONSTRAINT "PK_133f26d52c70b9fa3c2dbb3c89e" PRIMARY KEY (id);


--
-- Name: payments PK_197ab7af18c93fbb0c9b28b4a59; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT "PK_197ab7af18c93fbb0c9b28b4a59" PRIMARY KEY (id);


--
-- Name: audit_logs PK_1bb179d048bbc581caa3b013439; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT "PK_1bb179d048bbc581caa3b013439" PRIMARY KEY (id);


--
-- Name: sessions PK_3238ef96f18b355b671619111bc; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT "PK_3238ef96f18b355b671619111bc" PRIMARY KEY (id);


--
-- Name: promotions PK_380cecbbe3ac11f0e5a7c452c34; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.promotions
    ADD CONSTRAINT "PK_380cecbbe3ac11f0e5a7c452c34" PRIMARY KEY (id);


--
-- Name: patient_files PK_3bd24197d470559ed86ef22d3fa; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.patient_files
    ADD CONSTRAINT "PK_3bd24197d470559ed86ef22d3fa" PRIMARY KEY (id);


--
-- Name: physiotherapists PK_443be8440ad6d8cf08f07fd5f07; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.physiotherapists
    ADD CONSTRAINT "PK_443be8440ad6d8cf08f07fd5f07" PRIMARY KEY (id);


--
-- Name: body_measurements PK_474282e620ea0cd4fe5d8cbce0f; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.body_measurements
    ADD CONSTRAINT "PK_474282e620ea0cd4fe5d8cbce0f" PRIMARY KEY (id);


--
-- Name: appointments PK_4a437a9a27e948726b8bb3e36ad; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT "PK_4a437a9a27e948726b8bb3e36ad" PRIMARY KEY (id);


--
-- Name: stock_movements PK_57a26b190618550d8e65fb860e7; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT "PK_57a26b190618550d8e65fb860e7" PRIMARY KEY (id);


--
-- Name: product_batches PK_843fa9e28be96c903f8c71292fc; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.product_batches
    ADD CONSTRAINT "PK_843fa9e28be96c903f8c71292fc" PRIMARY KEY (id);


--
-- Name: emergency_contacts PK_8be191845b6fca1c4e5ba5bd7d1; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.emergency_contacts
    ADD CONSTRAINT "PK_8be191845b6fca1c4e5ba5bd7d1" PRIMARY KEY (id);


--
-- Name: assessments PK_a3442bd80a00e9111cefca57f6c; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.assessments
    ADD CONSTRAINT "PK_a3442bd80a00e9111cefca57f6c" PRIMARY KEY (id);


--
-- Name: users PK_a3ffb1c0c8416b9fc6f907b7433; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY (id);


--
-- Name: patients PK_a7f0b9fcbb3469d5ec0b0aceaa7; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.patients
    ADD CONSTRAINT "PK_a7f0b9fcbb3469d5ec0b0aceaa7" PRIMARY KEY (id);


--
-- Name: sale_notes PK_ab01ae0d0eefbf20f3e0c2570cf; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.sale_notes
    ADD CONSTRAINT "PK_ab01ae0d0eefbf20f3e0c2570cf" PRIMARY KEY (id);


--
-- Name: roles PK_c1433d71a4838793a49dcad46ab; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT "PK_c1433d71a4838793a49dcad46ab" PRIMARY KEY (id);


--
-- Name: medical_records PK_c200c0b76638124b7ed51424823; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.medical_records
    ADD CONSTRAINT "PK_c200c0b76638124b7ed51424823" PRIMARY KEY (id);


--
-- Name: patient_treatments PK_c89aa4ebe2ebbb0185c594fbcbc; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.patient_treatments
    ADD CONSTRAINT "PK_c89aa4ebe2ebbb0185c594fbcbc" PRIMARY KEY (id);


--
-- Name: treatment_packages PK_dde74c5da6a79d61afc35c8b538; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.treatment_packages
    ADD CONSTRAINT "PK_dde74c5da6a79d61afc35c8b538" PRIMARY KEY (id);


--
-- Name: session_products PK_fc489c74be684d3d8da335116e8; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.session_products
    ADD CONSTRAINT "PK_fc489c74be684d3d8da335116e8" PRIMARY KEY (id);


--
-- Name: sale_notes UQ_5e983a29c08ad8b3b05cb83c601; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.sale_notes
    ADD CONSTRAINT "UQ_5e983a29c08ad8b3b05cb83c601" UNIQUE (number);


--
-- Name: roles UQ_648e3f5447f725579d7d4ffdfb7; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT "UQ_648e3f5447f725579d7d4ffdfb7" UNIQUE (name);


--
-- Name: medical_records UQ_7c2c9d4fe663e3330d503bf4407; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.medical_records
    ADD CONSTRAINT "UQ_7c2c9d4fe663e3330d503bf4407" UNIQUE ("patientId");


--
-- Name: treatment_packages UQ_8ca18c3bef2d2d13238e5c54efe; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.treatment_packages
    ADD CONSTRAINT "UQ_8ca18c3bef2d2d13238e5c54efe" UNIQUE (name);


--
-- Name: users UQ_97672ac88f789774dd47f7c8be3; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE (email);


--
-- Name: products UQ_c44ac33a05b144dd0d9ddcf9327; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT "UQ_c44ac33a05b144dd0d9ddcf9327" UNIQUE (sku);


--
-- Name: product_batches UQ_cf0d703c5989a9ff8bdfc339893; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.product_batches
    ADD CONSTRAINT "UQ_cf0d703c5989a9ff8bdfc339893" UNIQUE ("productId", "lotCode");


--
-- Name: treatments UQ_de2888dcde8135208d7c620be55; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.treatments
    ADD CONSTRAINT "UQ_de2888dcde8135208d7c620be55" UNIQUE (name);


--
-- Name: patients UQ_ec66d59a51a2b7430e7bc5c0787; Type: CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.patients
    ADD CONSTRAINT "UQ_ec66d59a51a2b7430e7bc5c0787" UNIQUE (code);


--
-- Name: IDX_093a4f871d059882bbf77fc42f; Type: INDEX; Schema: public; Owner: spa
--

CREATE INDEX "IDX_093a4f871d059882bbf77fc42f" ON public.emergency_contacts USING btree ("patientId");


--
-- Name: IDX_1191dea7ebf8b3f65e66a11879; Type: INDEX; Schema: public; Owner: spa
--

CREATE INDEX "IDX_1191dea7ebf8b3f65e66a11879" ON public.assessments USING btree ("patientId");


--
-- Name: IDX_13c2e57cb81b44f062ba24df57; Type: INDEX; Schema: public; Owner: spa
--

CREATE INDEX "IDX_13c2e57cb81b44f062ba24df57" ON public.appointments USING btree ("patientId");


--
-- Name: IDX_54b6dd2fd2f45a80046914dcb4; Type: INDEX; Schema: public; Owner: spa
--

CREATE INDEX "IDX_54b6dd2fd2f45a80046914dcb4" ON public.informed_consents USING btree ("patientId");


--
-- Name: IDX_6312a30a5e2e320febec0b4675; Type: INDEX; Schema: public; Owner: spa
--

CREATE INDEX "IDX_6312a30a5e2e320febec0b4675" ON public.patient_files USING btree ("patientId");


--
-- Name: IDX_8ccc5ba2e12b5a1c358a574534; Type: INDEX; Schema: public; Owner: spa
--

CREATE INDEX "IDX_8ccc5ba2e12b5a1c358a574534" ON public.payments USING btree ("saleNoteId");


--
-- Name: IDX_939f03487247fc2bdbc4ff6ab8; Type: INDEX; Schema: public; Owner: spa
--

CREATE INDEX "IDX_939f03487247fc2bdbc4ff6ab8" ON public.payments USING btree ("paidAt");


--
-- Name: IDX_9942e87d3bdb73cd4740345b0b; Type: INDEX; Schema: public; Owner: spa
--

CREATE INDEX "IDX_9942e87d3bdb73cd4740345b0b" ON public.appointments USING btree ("startsAt");


--
-- Name: IDX_9e2d6e37d9a24bdb410609e5c4; Type: INDEX; Schema: public; Owner: spa
--

CREATE INDEX "IDX_9e2d6e37d9a24bdb410609e5c4" ON public.patient_treatments USING btree ("patientId");


--
-- Name: IDX_a3acb59db67e977be45e382fc5; Type: INDEX; Schema: public; Owner: spa
--

CREATE INDEX "IDX_a3acb59db67e977be45e382fc5" ON public.stock_movements USING btree ("productId");


--
-- Name: IDX_a9af6b7e40b0b2f0ba730cd4c2; Type: INDEX; Schema: public; Owner: spa
--

CREATE INDEX "IDX_a9af6b7e40b0b2f0ba730cd4c2" ON public.sessions USING btree ("patientId");


--
-- Name: IDX_c69efb19bf127c97e6740ad530; Type: INDEX; Schema: public; Owner: spa
--

CREATE INDEX "IDX_c69efb19bf127c97e6740ad530" ON public.audit_logs USING btree ("createdAt");


--
-- Name: IDX_cdfddba10392165000982b263d; Type: INDEX; Schema: public; Owner: spa
--

CREATE INDEX "IDX_cdfddba10392165000982b263d" ON public.sessions USING btree ("sessionAt");


--
-- Name: IDX_e70fc66986e8cf6e5d2b6c31ba; Type: INDEX; Schema: public; Owner: spa
--

CREATE INDEX "IDX_e70fc66986e8cf6e5d2b6c31ba" ON public.sale_notes USING btree ("patientId");


--
-- Name: IDX_e8a2a176732819f059f17a0649; Type: INDEX; Schema: public; Owner: spa
--

CREATE INDEX "IDX_e8a2a176732819f059f17a0649" ON public.patients USING btree ("documentId");


--
-- Name: IDX_e8b10920417fc0489a25c97957; Type: INDEX; Schema: public; Owner: spa
--

CREATE INDEX "IDX_e8b10920417fc0489a25c97957" ON public.body_measurements USING btree ("patientId");


--
-- Name: emergency_contacts FK_093a4f871d059882bbf77fc42f7; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.emergency_contacts
    ADD CONSTRAINT "FK_093a4f871d059882bbf77fc42f7" FOREIGN KEY ("patientId") REFERENCES public.patients(id) ON DELETE CASCADE;


--
-- Name: session_products FK_102db2995f58f3bb0a06c2b6b94; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.session_products
    ADD CONSTRAINT "FK_102db2995f58f3bb0a06c2b6b94" FOREIGN KEY ("productId") REFERENCES public.products(id);


--
-- Name: assessments FK_1191dea7ebf8b3f65e66a118791; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.assessments
    ADD CONSTRAINT "FK_1191dea7ebf8b3f65e66a118791" FOREIGN KEY ("patientId") REFERENCES public.patients(id) ON DELETE CASCADE;


--
-- Name: appointments FK_13c2e57cb81b44f062ba24df57d; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT "FK_13c2e57cb81b44f062ba24df57d" FOREIGN KEY ("patientId") REFERENCES public.patients(id) ON DELETE CASCADE;


--
-- Name: sessions FK_31135490240ddab1bceaf9a5208; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT "FK_31135490240ddab1bceaf9a5208" FOREIGN KEY ("patientTreatmentId") REFERENCES public.patient_treatments(id);


--
-- Name: patient_treatments FK_312198d6c679f5f8dd8c16759ec; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.patient_treatments
    ADD CONSTRAINT "FK_312198d6c679f5f8dd8c16759ec" FOREIGN KEY ("treatmentId") REFERENCES public.treatments(id);


--
-- Name: users FK_368e146b785b574f42ae9e53d5e; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT "FK_368e146b785b574f42ae9e53d5e" FOREIGN KEY ("roleId") REFERENCES public.roles(id);


--
-- Name: sessions FK_3c22a3df7e3de4ce4cf300f0e36; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT "FK_3c22a3df7e3de4ce4cf300f0e36" FOREIGN KEY ("physiotherapistId") REFERENCES public.physiotherapists(id);


--
-- Name: informed_consents FK_54b6dd2fd2f45a80046914dcb44; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.informed_consents
    ADD CONSTRAINT "FK_54b6dd2fd2f45a80046914dcb44" FOREIGN KEY ("patientId") REFERENCES public.patients(id) ON DELETE CASCADE;


--
-- Name: patient_files FK_6312a30a5e2e320febec0b46759; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.patient_files
    ADD CONSTRAINT "FK_6312a30a5e2e320febec0b46759" FOREIGN KEY ("patientId") REFERENCES public.patients(id) ON DELETE CASCADE;


--
-- Name: informed_consents FK_6de01294df686ee2983199efcb5; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.informed_consents
    ADD CONSTRAINT "FK_6de01294df686ee2983199efcb5" FOREIGN KEY ("treatmentId") REFERENCES public.treatments(id);


--
-- Name: stock_movements FK_77f13cc163fba94b261499f80fd; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT "FK_77f13cc163fba94b261499f80fd" FOREIGN KEY ("batchId") REFERENCES public.product_batches(id) ON DELETE SET NULL;


--
-- Name: medical_records FK_7c2c9d4fe663e3330d503bf4407; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.medical_records
    ADD CONSTRAINT "FK_7c2c9d4fe663e3330d503bf4407" FOREIGN KEY ("patientId") REFERENCES public.patients(id) ON DELETE CASCADE;


--
-- Name: payments FK_8ccc5ba2e12b5a1c358a5745342; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT "FK_8ccc5ba2e12b5a1c358a5745342" FOREIGN KEY ("saleNoteId") REFERENCES public.sale_notes(id) ON DELETE CASCADE;


--
-- Name: patient_treatments FK_9e2d6e37d9a24bdb410609e5c46; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.patient_treatments
    ADD CONSTRAINT "FK_9e2d6e37d9a24bdb410609e5c46" FOREIGN KEY ("patientId") REFERENCES public.patients(id) ON DELETE CASCADE;


--
-- Name: stock_movements FK_a3acb59db67e977be45e382fc56; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT "FK_a3acb59db67e977be45e382fc56" FOREIGN KEY ("productId") REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: product_batches FK_a42c363530fc3e009f1e22197b6; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.product_batches
    ADD CONSTRAINT "FK_a42c363530fc3e009f1e22197b6" FOREIGN KEY ("productId") REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: sessions FK_a9af6b7e40b0b2f0ba730cd4c21; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT "FK_a9af6b7e40b0b2f0ba730cd4c21" FOREIGN KEY ("patientId") REFERENCES public.patients(id) ON DELETE CASCADE;


--
-- Name: assessments FK_bb2b0d5269d2eff86b8aa76acbd; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.assessments
    ADD CONSTRAINT "FK_bb2b0d5269d2eff86b8aa76acbd" FOREIGN KEY ("physiotherapistId") REFERENCES public.physiotherapists(id);


--
-- Name: sessions FK_bb7e43de581d910086d45d2a903; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT "FK_bb7e43de581d910086d45d2a903" FOREIGN KEY ("treatmentId") REFERENCES public.treatments(id);


--
-- Name: physiotherapists FK_cf7a63363a8cfde880292e54148; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.physiotherapists
    ADD CONSTRAINT "FK_cf7a63363a8cfde880292e54148" FOREIGN KEY ("userId") REFERENCES public.users(id);


--
-- Name: patient_treatments FK_d840a781a10ce7fb84112a77260; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.patient_treatments
    ADD CONSTRAINT "FK_d840a781a10ce7fb84112a77260" FOREIGN KEY ("packageId") REFERENCES public.treatment_packages(id);


--
-- Name: appointments FK_e12192881c5d7336e0de7811b65; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT "FK_e12192881c5d7336e0de7811b65" FOREIGN KEY ("treatmentId") REFERENCES public.treatments(id);


--
-- Name: sale_notes FK_e70fc66986e8cf6e5d2b6c31bae; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.sale_notes
    ADD CONSTRAINT "FK_e70fc66986e8cf6e5d2b6c31bae" FOREIGN KEY ("patientId") REFERENCES public.patients(id);


--
-- Name: appointments FK_e7c96a44aad258cfd6520e47e70; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT "FK_e7c96a44aad258cfd6520e47e70" FOREIGN KEY ("physiotherapistId") REFERENCES public.physiotherapists(id);


--
-- Name: body_measurements FK_e8b10920417fc0489a25c97957e; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.body_measurements
    ADD CONSTRAINT "FK_e8b10920417fc0489a25c97957e" FOREIGN KEY ("patientId") REFERENCES public.patients(id) ON DELETE CASCADE;


--
-- Name: session_products FK_eafc5b9847761f3822386b027e2; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.session_products
    ADD CONSTRAINT "FK_eafc5b9847761f3822386b027e2" FOREIGN KEY ("sessionId") REFERENCES public.sessions(id) ON DELETE CASCADE;


--
-- Name: patient_treatments FK_f91fe1658b688022957afcee86b; Type: FK CONSTRAINT; Schema: public; Owner: spa
--

ALTER TABLE ONLY public.patient_treatments
    ADD CONSTRAINT "FK_f91fe1658b688022957afcee86b" FOREIGN KEY ("promotionId") REFERENCES public.promotions(id);


--
-- PostgreSQL database dump complete
--

\unrestrict d4GhssTNxOv3S051HVouJYqPvbwwQztC4uZ3vyOHd5zImzxeQK3TL9P7fS2csBv

