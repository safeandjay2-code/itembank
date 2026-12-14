// สแกนกระดาษคำตอบ A-Level — กล้องมือถือ (หลัก) · อัปโหลดภาพ/PDF (เสริม)
//   ชุดมาจาก QR · ผู้เรียนจับคู่จากเลขที่ที่ระบาย · ไม่พบ/ไม่ชัด → ถามครูให้เลือกผู้เรียน (ไม่บันทึกเงียบ)
//   ชุดเดิมของผู้เรียนเดิมสแกนซ้ำ → ถามว่าแทนที่หรือคงผลเดิม · ภาพไม่ออกจากเครื่อง — เซิร์ฟเวอร์ตรวจคะแนนเอง
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { repo } from '../../data';
import { href, navigate, type Route } from '../../ui/router';
import { DEFAULT_SCAN, scanConfigFromSettings, type ScanConfig } from '../scan/grade';
import { SheetReader, readAlevel } from '../scan/reader';
import { fileImages, videoFrame } from '../scan/sources';
import { feedback, unlockAudio } from '../scan/feedback';
import type { AlevelReadResult } from '../scan/omr';
import { Icon } from '../onet/Icon';
import { AlevelStabilizer, alevelSubmitInput, learnerForRead, processAlevelRead, scoreText, type AlevelOkRead } from './scanFlow';
import type { AlevelLearner, AlevelSetSummary } from './types';
import '../onet/onet.css';
import './alevel.css';

type Tab = 'camera' | 'upload';
type Pending =
  | { id: number; type: 'learner'; read: AlevelOkRead; label: string }
  | { id: number; type: 'dup'; read: AlevelOkRead; learner: AlevelLearner; old: number; label: string };
interface Done { kind: 'ok' | 'remark' | 'warn' | 'dup'; title: string; detail?: string; learnerId?: string }
type Outcome = { text: string; kind: Done['kind'] };

let pendSeq = 0;

export function AlevelScanPage({ route }: { route: Route }) {
  const [sets, setSets] = useState<AlevelSetSummary[]>([]);
  const [learners, setLearners] = useState<AlevelLearner[] | null>(null);
  const [cfg, setCfg] = useState<ScanConfig>(DEFAULT_SCAN);
  const [pending, setPending] = useState<Pending[]>([]);
  const [last, setLast] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tab = (route.params.get('tab') as Tab) || 'camera';
  const reader = useMemo(() => new SheetReader(), []);
  useEffect(() => () => reader.dispose(), [reader]);
  const learnersRef = useRef<AlevelLearner[]>([]);
  learnersRef.current = learners ?? [];

  useEffect(() => {
    repo.alevel.catalog().then((c) => setSets(c.sets), (e) => setError((e as Error).message));
    repo.alevel.learnerList().then(setLearners, (e) => setError((e as Error).message));
    repo.getSettings().then((s) => setCfg(scanConfigFromSettings(s)), () => {});
  }, []);

  const submit = useCallback(async (r: AlevelOkRead, l: AlevelLearner, replace = false): Promise<Outcome> => {
    try {
      const res = await repo.alevel.submit(alevelSubmitInput(l.id, r, replace));
      if (res.status === 'duplicate') {
        setPending((p) => [...p, { id: ++pendSeq, type: 'dup', read: r, learner: l, old: res.existing.score, label: `ชุดที่ ${r.setNo}` }]);
        feedback('warn');
        setLast({ kind: 'dup', title: `${l.name} ชุดที่ ${r.setNo} สแกนไปแล้ว`, detail: 'เลือกด้านบนว่าจะใช้ผลใหม่หรือไม่' });
        return { text: `ชุดที่ ${r.setNo} · ${l.name}: สแกนไปแล้ว — เลือกด้านบน`, kind: 'dup' };
      }
      const rem = alevelSubmitInput(l.id, r).remarks;
      const notes = [...(res.setMismatch ? [`รหัสชุดที่ระบาย (${r.interp.bubbledSet ?? 'ไม่ระบาย'}) ไม่ตรงกับ QR ชุดที่ ${r.setNo} — ใช้ชุดตาม QR`] : []),
        ...rem.map((m) => m.message)];
      const kind: Done['kind'] = notes.length ? 'remark' : 'ok';
      feedback(kind);
      setLast({ kind, learnerId: l.id,
        title: `${l.name} · ชุดที่ ${r.setNo} · ${scoreText(res.score)}/${scoreText(res.maxScore)} คะแนน (ถูก ${res.correctCount}/${res.itemCount} ข้อ)`,
        detail: notes.length ? notes.join(' · ') : res.status === 'replaced' ? 'แทนที่ผลเดิมแล้ว' : 'บันทึกแล้ว' });
      repo.alevel.learnerList().then(setLearners, () => {});
      return { text: `ชุดที่ ${r.setNo} · ${l.name} · ${scoreText(res.score)} คะแนน${notes.length ? ` · หมายเหตุ ${notes.length}` : ''}`, kind };
    } catch (e) {
      feedback('warn');
      setLast({ kind: 'warn', title: `บันทึกผลของ ${l.name} ไม่สำเร็จ`, detail: (e as Error).message });
      return { text: `ชุดที่ ${r.setNo} · ${l.name}: บันทึกไม่สำเร็จ`, kind: 'warn' };
    }
  }, []);

  const accept = useCallback(async (r: AlevelOkRead, label: string): Promise<Outcome> => {
    const l = learnerForRead(r, learnersRef.current);
    if (l) return submit(r, l);
    feedback('warn');
    setPending((p) => [...p, { id: ++pendSeq, type: 'learner', read: r, label }]);
    return { text: `ชุดที่ ${r.setNo} · ต้องเลือกผู้เรียน — ดูด้านบน`, kind: 'dup' };
  }, [submit]);

  if (learners === null) return error ? <div className="error" role="alert">{error}</div> : <p className="sub">กำลังโหลด…</p>;
  const setTab = (t: Tab) => navigate('/alevel/scan', { tab: t }, true);
  const ask = pending[0] ?? null;
  const resolve = (pid: number) => setPending((p) => p.filter((x) => x.id !== pid));

  return (
    <>
      <div className="crumb"><a href={href('/alevel')}>ห้อง A-Level</a> › สแกน</div>
      <div className="page-head">
        <div>
          <h1>สแกนกระดาษคำตอบ A-Level</h1>
          <p className="sub">ชุดอ่านจาก QR · ผู้เรียนจับคู่จากเลขที่ที่ระบาย ({learners.filter((l) => l.seatNo).length} คนมีเลขที่)</p>
        </div>
      </div>
      {!learners.length && <div className="error box" role="alert">ยังไม่มีผู้เรียน — <a href={href('/alevel')}>เพิ่มผู้เรียนก่อน</a></div>}
      {error && <div className="error box" role="alert">{error}</div>}

      {ask && <AskCard key={ask.id} p={ask} learners={learners} more={pending.length - 1}
        onPick={async (l) => { resolve(ask.id); await submit(ask.read, l, false); }}
        onReplace={async () => { resolve(ask.id); if (ask.type === 'dup') await submit(ask.read, ask.learner, true); }}
        onSkip={() => { resolve(ask.id); setLast({ kind: 'warn', title: ask.type === 'dup' ? 'คงผลเดิมไว้ (ไม่บันทึกแผ่นนี้)' : 'ข้ามแผ่นนี้แล้ว (ไม่บันทึก)' }); }} />}

      {last && !ask && (
        <div className={`scan-last ${last.kind}`} data-testid="alevel-last" style={{ marginBottom: 12 }}>
          <b>{last.title}</b>{last.detail && <span>{last.detail}</span>}
          {last.learnerId && <a href={href(`/alevel/learners/${last.learnerId}`)}>ดูระดับการ์ดทักษะ ›</a>}
        </div>
      )}

      <div className="tabs" role="group" aria-label="วิธีสแกน">
        <button aria-pressed={tab === 'camera'} onClick={() => setTab('camera')}>กล้อง</button>
        <button aria-pressed={tab === 'upload'} onClick={() => setTab('upload')}>อัปโหลดภาพ/PDF</button>
      </div>
      {tab === 'camera' && <Camera reader={reader} sets={sets} cfg={cfg} paused={!!ask} onAccept={(r) => accept(r, 'จากกล้อง')} />}
      {tab === 'upload' && <Upload reader={reader} sets={sets} cfg={cfg} onAccept={accept} />}
    </>
  );
}

function AskCard({ p, learners, more, onPick, onReplace, onSkip }: {
  p: Pending; learners: AlevelLearner[]; more: number; onPick: (l: AlevelLearner) => void; onReplace: () => void; onSkip: () => void;
}) {
  const s = p.read.interp.seat;
  const guess = learners.find((l) => l.seatNo != null && l.seatNo === (s.value ?? s.suggested)) ?? (learners.length === 1 ? learners[0] : null);
  const [pick, setPick] = useState(guess?.id ?? '');
  const chosen = learners.find((l) => l.id === pick) ?? null;
  return (
    <section className="card seat-ask al-ask" role="alertdialog" aria-label="ต้องให้ครูยืนยัน" data-testid="alevel-ask" style={{ marginBottom: 12 }}>
      {p.type === 'learner' ? (
        <>
          <h3 style={{ marginTop: 0 }}><Icon name="alert" /> แผ่นนี้ของใคร · ชุดที่ {p.read.setNo} ({p.label})</h3>
          <p className="sub" style={{ margin: '0 0 8px' }}>
            {s.value != null ? `เลขที่ที่ระบาย ${s.value} ยังไม่ตรงกับผู้เรียนคนใด` : 'อ่านเลขที่ไม่ได้หรือไม่ชัด'} — เลือกผู้เรียนจากรายชื่อ
          </p>
          <div className="actions wrap" style={{ alignItems: 'center' }}>
            <select aria-label="ผู้เรียน" value={pick} onChange={(e) => setPick(e.target.value)} data-testid="alevel-ask-learner">
              <option value="">— เลือกผู้เรียน —</option>
              {learners.map((l) => <option key={l.id} value={l.id}>{l.seatNo ? `${l.seatNo}. ` : ''}{l.name}</option>)}
            </select>
            <button className="btn" disabled={!chosen} onClick={() => chosen && onPick(chosen)}>บันทึกให้ {chosen?.name ?? ''}</button>
            <button className="btn ghost" onClick={onSkip}>ข้ามแผ่นนี้</button>
            {more > 0 && <span className="hint" style={{ margin: 0 }}>รออีก {more} แผ่น</span>}
          </div>
        </>
      ) : (
        <>
          <h3 style={{ marginTop: 0 }}><Icon name="alert" /> {p.learner.name} ชุดที่ {p.read.setNo} สแกนไปแล้ว</h3>
          <p className="sub" style={{ margin: '0 0 8px' }}>ผลเดิม {scoreText(p.old)} คะแนน — ใช้ผลใหม่แทน (เช่น สอบซ้ำ) หรือคงผลเดิม</p>
          <div className="actions wrap">
            <button className="btn" onClick={onReplace}>ใช้ผลใหม่ (แทนที่)</button>
            <button className="btn ghost" onClick={onSkip}>คงผลเดิม</button>
            {more > 0 && <span className="hint" style={{ margin: 0 }}>รออีก {more} แผ่น</span>}
          </div>
        </>
      )}
    </section>
  );
}

function Camera({ reader, sets, cfg, paused, onAccept }: {
  reader: SheetReader; sets: AlevelSetSummary[]; cfg: ScanConfig; paused: boolean; onAccept: (r: AlevelOkRead) => Promise<unknown>;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const grabRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const runRef = useRef(false);
  const pausedRef = useRef(paused);
  const setsRef = useRef(sets);
  pausedRef.current = paused;
  setsRef.current = sets;
  const [on, setOn] = useState(false);
  const [status, setStatus] = useState('');
  const [res, setRes] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const stop = useCallback(() => {
    runRef.current = false;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setOn(false);
  }, []);
  useEffect(() => stop, [stop]);

  async function start() {
    unlockAudio();
    setErr(null);
    if (!navigator.mediaDevices?.getUserMedia) { setErr('อุปกรณ์/เบราว์เซอร์นี้เปิดกล้องในหน้าเว็บไม่ได้ — ใช้แท็บ "อัปโหลดภาพ/PDF" แทน'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } },
      });
      streamRef.current = stream;
      const v = videoRef.current!;
      v.srcObject = stream;
      await v.play();
      setRes(`${v.videoWidth}×${v.videoHeight}`);
      setOn(true);
      runRef.current = true;
      loop();
    } catch (e) {
      setErr(`เปิดกล้องไม่ได้: ${(e as Error).message} — ตรวจว่าอนุญาตให้เว็บนี้ใช้กล้องแล้ว`);
    }
  }

  function overlay(r: AlevelReadResult | null) {
    const c = overlayRef.current, v = videoRef.current;
    if (!c || !v) return;
    if (c.width !== v.videoWidth || c.height !== v.videoHeight) { c.width = v.videoWidth; c.height = v.videoHeight; }
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    if (!r || !r.ok) return;
    const [tl, tr, bl, br] = r.corners;
    g.strokeStyle = '#22c55e'; g.lineWidth = Math.max(4, c.width / 250);
    g.beginPath(); g.moveTo(tl.x, tl.y); g.lineTo(tr.x, tr.y); g.lineTo(br.x, br.y); g.lineTo(bl.x, bl.y); g.closePath(); g.stroke();
  }

  async function loop() {
    const stab = new AlevelStabilizer(2, 1500);
    let frame = 0;
    grabRef.current ??= document.createElement('canvas');
    while (runRef.current) {
      if (pausedRef.current) { stab.reset(); setStatus('รอครูยืนยันด้านบนก่อน'); await new Promise((r) => setTimeout(r, 200)); continue; }
      const v = videoRef.current;
      const img = v ? videoFrame(v, grabRef.current) : null;
      if (!img) { await new Promise((r) => setTimeout(r, 100)); continue; }
      const { result } = await readAlevel(reader, img, 'alevel-camera', frame++);
      if (!runRef.current) break;
      overlay(result);
      const p = processAlevelRead(result, setsRef.current, cfg);
      if (p.kind === 'fail') { stab.push(null, performance.now()); setStatus(p.message); continue; }
      setStatus(`ชุดที่ ${p.setNo} · ${p.interp.seat.value ? `เลขที่ ${p.interp.seat.value}` : 'เลขที่ไม่ชัด'} — ถือนิ่ง ๆ`);
      const ok = stab.push(p, performance.now());
      if (!ok) continue;
      await onAccept(ok);
      setStatus('พร้อมแผ่นถัดไป');
    }
  }

  return (
    <section className="card scan-camera">
      {!on && (
        <div className="stack">
          <p>วางกระดาษคำตอบบนพื้นเรียบ ให้เห็นมุมดำครบ 4 มุม ระบบอ่านแล้วบันทึกเอง มีเสียง/สั่นเมื่อเสร็จแต่ละแผ่น</p>
          <div className="onet-tip"><Icon name="camera" /><span><b>ให้กระดาษเต็มจอ</b> (ถือมือถือแนวตั้ง ห่างพอให้เห็นมุมดำ 4 มุมพอดีขอบจอ)</span></div>
          <button className="btn big" onClick={start} data-testid="alevel-camera-start"><Icon name="camera" /> เปิดกล้องเพื่อสแกน</button>
          {err && <div className="error" role="alert">{err}</div>}
          <p className="hint">ภาพจากกล้องไม่ถูกบันทึกหรือส่งขึ้นเซิร์ฟเวอร์ — ส่งเฉพาะคำตอบที่อ่านได้</p>
        </div>
      )}
      <div className={`video-box ${on ? '' : 'hidden'}`}>
        <video ref={videoRef} playsInline muted />
        <canvas ref={overlayRef} />
      </div>
      {on && (
        <>
          <p className="scan-status" data-testid="alevel-scan-status" aria-live="polite">{status || 'กำลังเริ่มกล้อง…'}</p>
          <div className="actions wrap">
            <button className="btn ghost" onClick={stop}>ปิดกล้อง</button>
            <span className="hint" style={{ margin: 0, alignSelf: 'center' }}>กล้อง {res}</span>
          </div>
        </>
      )}
    </section>
  );
}

function Upload({ reader, sets, cfg, onAccept }: {
  reader: SheetReader; sets: AlevelSetSummary[]; cfg: ScanConfig; onAccept: (r: AlevelOkRead, label: string) => Promise<Outcome>;
}) {
  const [rows, setRows] = useState<Array<{ label: string } & Outcome>>([]);
  const [busy, setBusy] = useState<string | null>(null);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    unlockAudio();
    const out: typeof rows = [];
    const push = (r: (typeof rows)[number]) => { out.push(r); setRows([...out]); };
    for (const f of Array.from(files)) {
      try {
        for await (const pg of fileImages(f)) {
          setBusy(`กำลังอ่าน ${pg.label}`);
          const { result } = await readAlevel(reader, pg.image, 'alevel-upload');
          const p = processAlevelRead(result, sets, cfg);
          if (p.kind === 'fail') { push({ label: pg.label, text: p.message, kind: 'warn' }); continue; }
          push({ label: pg.label, ...(await onAccept(p, pg.label)) });
        }
      } catch (e) {
        push({ label: f.name, text: `เปิดไฟล์ไม่ได้: ${(e as Error).message}`, kind: 'warn' });
      }
    }
    setBusy(null);
  }

  return (
    <section className="card">
      <div className="stack">
        <p>เลือกภาพถ่ายกระดาษคำตอบ หรือไฟล์ PDF จากเครื่องสแกน (หลายไฟล์/หลายหน้าได้ · 1 แผ่นต่อภาพ)</p>
        <label className="btn file-btn">
          <Icon name="upload" /> เลือกไฟล์ภาพ/PDF
          <input type="file" accept="image/*,application/pdf,.pdf" multiple data-testid="alevel-upload-input"
            onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} disabled={!!busy} />
        </label>
        <p className="hint">ไฟล์ถูกอ่านในเครื่องนี้เท่านั้น ไม่อัปโหลดภาพไปที่ใด</p>
      </div>
      {busy && <p className="sub" aria-live="polite">{busy}…</p>}
      {rows.length > 0 && (
        <ul className="upload-results" data-testid="alevel-upload-results">
          {rows.map((r, i) => <li key={i} className={r.kind}><span className="label">{r.label}</span><span>{r.text}</span></li>)}
        </ul>
      )}
    </section>
  );
}
