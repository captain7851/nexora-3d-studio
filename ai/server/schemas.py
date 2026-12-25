# NEXORA 3D STUDIO v17k.4 — the shapes the local AI service sends and accepts. Same job fields and states as
# ai/contracts/provider.js, so the browser and the service agree.
import datetime, uuid

JOB_STATES = ['queued', 'preprocessing', 'generating', 'postprocessing', 'validating', 'completed', 'failed', 'cancelled']
FINAL = {'completed', 'failed', 'cancelled'}
NEXT = {'queued': ['preprocessing', 'generating'], 'preprocessing': ['generating'], 'generating': ['postprocessing', 'validating'],
        'postprocessing': ['validating'], 'validating': ['completed']}
ERROR_CODES = {'UNSUPPORTED', 'NOT_AVAILABLE', 'BAD_INPUT', 'TOO_LARGE', 'TIMEOUT', 'PROVIDER_FAILED', 'NO_OUTPUT', 'VALIDATION_FAILED', 'CANCELLED'}

def now(): return datetime.datetime.now(datetime.timezone.utc).isoformat()

def new_job(provider, input_type):
    return {'id': f"{provider.id}-{uuid.uuid4().hex[:12]}", 'providerId': provider.id, 'providerKind': provider.kind,
            'modelId': provider.model_id, 'modelVersion': provider.model_version, 'inputType': input_type,
            'state': 'queued', 'progress': None, 'startedAt': now(), 'finishedAt': None,
            'output': None, 'validation': None, 'error': None, 'history': [{'state': 'queued', 'at': now()}]}

class BadTransition(Exception): pass

def advance(job, state, **patch):
    if job['state'] in FINAL: raise BadTransition(f"job already {job['state']}")
    if state not in ('failed', 'cancelled') and state not in NEXT.get(job['state'], []): raise BadTransition(f"{job['state']} -> {state}")
    job['state'] = state; job.update(patch); job['history'].append({'state': state, 'at': now()})
    if state in FINAL: job['finishedAt'] = now()
    return job

def public(job):
    return {k: v for k, v in job.items() if not k.startswith('_')}
