# NEXORA 3D STUDIO v17k.4 — job queue for the local AI service. One job runs at a time (one GPU), others wait.
# Every job ends completed, failed or cancelled. Results live in memory until fetched or until the service stops;
# at most MAX_JOBS are kept.
import threading, traceback
from collections import OrderedDict
from schemas import new_job, advance, public, FINAL
from providers.base import ProviderUnavailable, Unsupported

MAX_JOBS = 50
MAX_RESULT = 200 * 1024 * 1024

class Jobs:
    def __init__(self, providers):
        self.providers = providers; self.jobs = OrderedDict(); self.lock = threading.Lock(); self.gpu = threading.Lock(); self.threads = []

    def submit(self, provider_id, input_type, payload, options):
        p = self.providers.get(provider_id)
        if not p: return None, (404, f'no provider called {provider_id}')
        caps = p.capabilities()
        if input_type == 'image' and not caps.get('image') or input_type == 'text' and not caps.get('text'):
            return None, (400, f'{p.name} cannot make a model from {"a picture" if input_type == "image" else "words"}')
        job = new_job(p, input_type); job['_cancel'] = threading.Event()
        with self.lock:
            self.jobs[job['id']] = job
            while len(self.jobs) > MAX_JOBS:
                old = next(iter(self.jobs));
                if self.jobs[old]['state'] in FINAL: self.jobs.pop(old)
                else: break
        t = threading.Thread(target=self._run, args=(p, job, input_type, payload, options), daemon=True); t.start(); self.threads.append(t)
        return public(job), None

    def _run(self, p, job, input_type, payload, options):
        cancelled = job['_cancel'].is_set
        def progress(pr): job['progress'] = pr
        try:
            with self.gpu:
                if cancelled(): advance(job, 'cancelled', error={'code': 'CANCELLED', 'message': 'cancelled before it started'}); return
                advance(job, 'generating')
                if input_type == 'image': r = p.generate_from_image(payload['bytes'], payload['mime'], options, progress, cancelled)
                else: r = p.generate_from_text(payload['text'], options, progress, cancelled)
            if cancelled(): advance(job, 'cancelled', error={'code': 'CANCELLED', 'message': 'cancelled'}); return
            if not r or not r.get('bytes'): advance(job, 'failed', error={'code': 'NO_OUTPUT', 'message': 'the model finished without a 3D file'}); return
            if len(r['bytes']) > MAX_RESULT: advance(job, 'failed', error={'code': 'TOO_LARGE', 'message': 'the 3D file is too large'}); return
            # the service only checks that a file exists; NEXORA in the browser validates the mesh before calling it done
            job['_result'] = r
            advance(job, 'validating', output={'format': r.get('format'), 'name': r.get('name'), 'bytes': len(r['bytes'])},
                    validation={'ok': None, 'detail': 'waiting for NEXORA in the browser to check the mesh'})
        except ProviderUnavailable as e: advance(job, 'failed', error={'code': 'NOT_AVAILABLE', 'message': str(e)})
        except Unsupported as e: advance(job, 'failed', error={'code': 'UNSUPPORTED', 'message': str(e)})
        except Exception as e:
            advance(job, 'failed', error={'code': 'PROVIDER_FAILED', 'message': f'{type(e).__name__}: {e}'[:400]}); traceback.print_exc()

    def get(self, job_id):
        j = self.jobs.get(job_id); return public(j) if j else None

    def result(self, job_id):
        j = self.jobs.get(job_id); return j.get('_result') if j else None

    def cancel(self, job_id):
        j = self.jobs.get(job_id)
        if not j: return None
        j['_cancel'].set()
        if j['state'] == 'validating':  # finished on the service side but not yet accepted: cancel now
            advance(j, 'cancelled', error={'code': 'CANCELLED', 'message': 'cancelled'})
        return public(j)

    def shutdown(self):
        for j in self.jobs.values():
            if j['state'] not in FINAL: j['_cancel'].set()
        for t in self.threads: t.join(timeout=5)
