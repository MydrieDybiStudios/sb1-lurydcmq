-- Separate and revocable authorizations for display and publication.
-- No legal document or verified eligibility is seeded. No anonymous endpoint is granted.
CREATE TABLE edu.project_consent_documents(
 purpose text NOT NULL CHECK (purpose IN ('publication','display_rights')),
 document_version text NOT NULL CHECK (length(document_version) BETWEEN 1 AND 80),
 title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
 body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 50000),
 approved_at timestamptz NOT NULL,
 PRIMARY KEY(purpose,document_version)
);
CREATE TABLE edu.project_consent_config(
 purpose text PRIMARY KEY CHECK (purpose IN ('publication','display_rights')),
 active_version text NOT NULL,
 FOREIGN KEY(purpose,active_version) REFERENCES edu.project_consent_documents(purpose,document_version)
);
-- Written only by a trusted operator after a legally approved verification process.
-- No user-supplied date of birth, guardian data, or unverified self-declaration.
CREATE TABLE edu.project_consent_eligibility(
 actor uuid PRIMARY KEY, verified_at timestamptz NOT NULL, revoked_at timestamptz
);
CREATE TABLE edu.project_publication_contributors(
 project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
 actor uuid NOT NULL, PRIMARY KEY(project_id,actor)
);
CREATE TABLE edu.project_publication_coverage(
 project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
 verified_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE edu.project_publication_drafts(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
 project_title text NOT NULL,
 synopsis text NOT NULL CHECK (length(synopsis) BETWEEN 1 AND 1200),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(project_id,id)
);
CREATE TABLE edu.project_publication_candidate(
 project_id uuid PRIMARY KEY, draft_id uuid NOT NULL,
 FOREIGN KEY(project_id,draft_id) REFERENCES edu.project_publication_drafts(project_id,id) ON DELETE CASCADE
);
CREATE TABLE edu.project_consent_receipts(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor uuid NOT NULL,
 purpose text NOT NULL,
 document_version text NOT NULL,
 project_id uuid NOT NULL,
 draft_id uuid NOT NULL,
 decision boolean NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(purpose,document_version) REFERENCES edu.project_consent_documents(purpose,document_version),
 FOREIGN KEY(project_id,draft_id) REFERENCES edu.project_publication_drafts(project_id,id) ON DELETE CASCADE
);
CREATE INDEX project_consent_recent ON edu.project_consent_receipts(actor,purpose,draft_id,id DESC);
ALTER TABLE edu.project_consent_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE edu.project_consent_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE edu.project_consent_eligibility ENABLE ROW LEVEL SECURITY;
ALTER TABLE edu.project_publication_contributors ENABLE ROW LEVEL SECURITY;
ALTER TABLE edu.project_publication_coverage ENABLE ROW LEVEL SECURITY;
ALTER TABLE edu.project_publication_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE edu.project_publication_candidate ENABLE ROW LEVEL SECURITY;
ALTER TABLE edu.project_consent_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON edu.project_consent_documents, edu.project_consent_config, edu.project_consent_eligibility,
 edu.project_publication_contributors, edu.project_publication_coverage, edu.project_publication_drafts, edu.project_publication_candidate,
 edu.project_consent_receipts FROM PUBLIC,anon,authenticated;

INSERT INTO edu.project_publication_contributors(project_id,actor)
 SELECT id,owner_id FROM public.projects WHERE owner_id IS NOT NULL
 UNION SELECT project_id,user_id FROM public.project_members WHERE user_id IS NOT NULL
 ON CONFLICT DO NOTHING;

CREATE FUNCTION edu.project_consent_document_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN RAISE EXCEPTION 'project_consent_document_immutable'; END $$;
CREATE TRIGGER edu_project_consent_immutable_document BEFORE UPDATE OR DELETE ON edu.project_consent_documents
 FOR EACH ROW EXECUTE FUNCTION edu.project_consent_document_immutable();

CREATE FUNCTION edu.project_consent_valid(who uuid, kind text, ver text, edition uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT edu.allowed(who)
   AND EXISTS (SELECT 1 FROM edu.project_consent_eligibility e WHERE e.actor=who AND e.revoked_at IS NULL)
   AND coalesce((SELECT r.decision AND r.document_version=ver FROM edu.project_consent_receipts r
    WHERE r.actor=who AND r.purpose=kind AND r.draft_id IS NOT DISTINCT FROM edition ORDER BY id DESC LIMIT 1),false)
$$;

CREATE FUNCTION edu.project_publication_ready(pid uuid, requested_summary text DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(
  SELECT 1 FROM edu.project_consent_config c
  JOIN edu.project_publication_candidate x ON x.project_id=pid
  JOIN edu.project_publication_drafts d ON d.id=x.draft_id
  JOIN public.projects p ON p.id=x.project_id
  JOIN edu.project_publication_coverage covered ON covered.project_id=p.id
  JOIN edu.project_consent_config license ON license.purpose='display_rights'
  WHERE c.purpose='publication' AND p.title=d.project_title
    AND (requested_summary IS NULL OR requested_summary=d.synopsis)
    AND p.owner_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM (
       SELECT p.owner_id AS actor
       UNION SELECT m.user_id FROM public.project_members m WHERE m.project_id=p.id
       UNION SELECT ar.actor FROM edu.project_publication_contributors ar WHERE ar.project_id=p.id
      ) team WHERE edu.project_consent_valid(team.actor,'publication',c.active_version,d.id) IS NOT TRUE
         OR edu.project_consent_valid(team.actor,'display_rights',license.active_version,d.id) IS NOT TRUE
    )
 )
$$;

CREATE FUNCTION edu.project_consent_remember_contributor() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE p uuid; who uuid;
BEGIN
 IF TG_TABLE_NAME='projects' THEN
   p:=NEW.id; who:=NEW.owner_id;
   IF TG_OP='INSERT' AND auth.uid()=who THEN
     INSERT INTO edu.project_publication_coverage(project_id) VALUES(p) ON CONFLICT DO NOTHING;
   END IF;
 ELSE p:=NEW.project_id; who:=NEW.user_id; END IF;
 IF who IS NOT NULL THEN
   INSERT INTO edu.project_publication_contributors(project_id,actor) VALUES(p,who) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER edu_project_consent_project_authorship AFTER INSERT OR UPDATE OF owner_id ON public.projects
 FOR EACH ROW EXECUTE FUNCTION edu.project_consent_remember_contributor();
CREATE TRIGGER edu_project_consent_member_authorship AFTER INSERT OR UPDATE OF user_id,project_id ON public.project_members
 FOR EACH ROW EXECUTE FUNCTION edu.project_consent_remember_contributor();

CREATE FUNCTION public.edu_project_consent(purpose text, action text, project_id uuid DEFAULT NULL,
 version text DEFAULT NULL, publication_summary text DEFAULT NULL, draft_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE me uuid:=auth.uid(); pid uuid:=$3; doc edu.project_consent_documents%ROWTYPE;
 d edu.project_publication_drafts%ROWTYPE; prior edu.project_consent_receipts%ROWTYPE;
 owner uuid; project_title text; permitted boolean; active_member boolean:=false; synopsis text;
BEGIN
 IF edu.allowed(me) IS NOT TRUE OR $1 IS NULL OR $1 NOT IN ('publication','display_rights')
   OR $2 IS NULL OR $2 NOT IN ('status','accept','withdraw','prepare') THEN
   RAISE EXCEPTION 'project_consent_denied' USING ERRCODE='42501';
 END IF;
 IF $1 IN ('publication','display_rights') THEN
  SELECT p.owner_id,p.title INTO owner,project_title FROM public.projects p WHERE p.id=pid;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM edu.project_publication_contributors ar WHERE ar.project_id=pid AND ar.actor=me) THEN
    RAISE EXCEPTION 'project_consent_denied' USING ERRCODE='42501';
  END IF;
  SELECT me=owner OR EXISTS(SELECT 1 FROM public.project_members m WHERE m.project_id=pid AND m.user_id=me)
    INTO active_member;
 END IF;
 -- Serialize self-accept/withdraw and changes of candidate, without reusing other features' locks.
 IF $2<>'status' THEN
   PERFORM pg_advisory_xact_lock(hashtextextended('edu.project.consent:'||coalesce(pid::text,me::text),0));
 END IF;
 SELECT z.* INTO doc FROM edu.project_consent_config c JOIN edu.project_consent_documents z
  ON z.purpose=c.purpose AND z.document_version=c.active_version WHERE c.purpose=$1;
 SELECT EXISTS(SELECT 1 FROM edu.project_consent_eligibility e WHERE e.actor=me AND e.revoked_at IS NULL) INTO permitted;
 IF $1 IN ('publication','display_rights') THEN
   SELECT v.* INTO d FROM edu.project_publication_candidate c JOIN edu.project_publication_drafts v ON v.id=c.draft_id
   WHERE c.project_id=pid;
 END IF;
 IF $2='prepare' THEN
   synopsis:=btrim(coalesce($5,''));
   IF $1<>'publication' OR me<>owner OR doc.document_version IS NULL OR length(synopsis) NOT BETWEEN 1 AND 1200
      OR project_title IS NULL OR NOT permitted THEN
     RAISE EXCEPTION 'project_consent_cannot_prepare';
   END IF;
   IF d.id IS NULL OR d.synopsis IS DISTINCT FROM synopsis OR d.project_title IS DISTINCT FROM project_title THEN
      INSERT INTO edu.project_publication_drafts(project_id,project_title,synopsis)
        VALUES(pid,project_title,synopsis) RETURNING * INTO d;
      INSERT INTO edu.project_publication_candidate(project_id,draft_id) VALUES(pid,d.id)
        ON CONFLICT ON CONSTRAINT project_publication_candidate_pkey DO UPDATE SET draft_id=excluded.draft_id;
   END IF;
 END IF;
 SELECT r.* INTO prior FROM edu.project_consent_receipts r
  WHERE r.actor=me AND r.purpose=$1 AND r.draft_id IS NOT DISTINCT FROM d.id
  ORDER BY r.id DESC LIMIT 1;
 IF $2='accept' THEN
   IF NOT permitted OR doc.document_version IS NULL OR doc.document_version IS DISTINCT FROM $4
      OR ($1 IN ('publication','display_rights') AND (d.id IS NULL OR d.id IS DISTINCT FROM $6 OR d.project_title IS DISTINCT FROM project_title)) THEN
      RAISE EXCEPTION 'project_consent_unavailable' USING ERRCODE='42501';
   END IF;
   IF prior.decision IS NOT TRUE OR prior.document_version IS DISTINCT FROM doc.document_version THEN
    INSERT INTO edu.project_consent_receipts(actor,purpose,document_version,project_id,draft_id,decision)
       VALUES(me,$1,doc.document_version,pid,d.id,true);
   END IF;
 ELSIF $2='withdraw' THEN
   IF ($1 IN ('publication','display_rights') AND (d.id IS NULL OR d.id IS DISTINCT FROM $6)) THEN
      RAISE EXCEPTION 'project_consent_unavailable' USING ERRCODE='42501';
   END IF;
   IF prior.decision IS TRUE THEN
     INSERT INTO edu.project_consent_receipts(actor,purpose,document_version,project_id,draft_id,decision)
        VALUES(me,$1,prior.document_version,pid,d.id,false);
   END IF;
 END IF;
 RETURN jsonb_build_object('enabled',doc.document_version IS NOT NULL,'eligible',permitted,
    'version',doc.document_version,'title',doc.title,'body',doc.body,'draft_id',d.id,
    'project_title',d.project_title,'summary',d.synopsis,'current_member',active_member,
    'accepted',doc.document_version IS NOT NULL AND d.id IS NOT NULL
       AND edu.project_consent_valid(me,$1,doc.document_version,d.id),
    'ready',$1 IN ('publication','display_rights') AND edu.project_publication_ready(pid),
    'can_prepare',$1='publication' AND me=owner AND permitted AND doc.document_version IS NOT NULL);
END $$;
REVOKE ALL ON FUNCTION edu.project_consent_document_immutable(),edu.project_consent_valid(uuid,text,text,uuid),
 edu.project_publication_ready(uuid,text),edu.project_consent_remember_contributor(),
 public.edu_project_consent(text,text,uuid,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.edu_project_consent(text,text,uuid,text,text,uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';
