import { useEffect, useRef } from 'react';

const CAPS = [
    "Welcome to your trusted destination for premium second-hand finds. We carefully curate each item to ensure quality and reliability, giving pre-loved goods a new life.",
    "When you find something you love, clicking Buy reserves the item in your cart for exactly five minutes, with a visible countdown timer.",
    "If checkout isn't finished in that time, the item safely returns to available stock for others.",
    "We thoroughly check all items so you can shop with confidence and proceed to a quick checkout.",
];

export default function HowItWorks() {
    const stageRef   = useRef(null);
    const fillRef    = useRef(null);
    const capRef     = useRef(null);
    const ppRef      = useRef(null);
    const nrRef      = useRef(null);
    const barRef     = useRef(null);
    const stateRef   = useRef({ t: 0, playing: true, cur: -1, last: 0, narr: false, rafId: null });

    useEffect(() => {
        const D = 7000, N = 4, T = D * N;
        const st = stateRef.current;
        st.last = performance.now();

        const scenes = Array.from(stageRef.current.querySelectorAll('.hiw-scene'));
        const fill   = fillRef.current;
        const cap    = capRef.current;
        const pp     = ppRef.current;

        function mm(s) {
            return '0' + Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
        }

        function count(el, from, to, ms, fmt) {
            if (!el) return;
            const start = performance.now();
            const key = start;
            el._k = key;
            (function f() {
                const p = Math.min(1, (performance.now() - start) / ms);
                el.textContent = fmt(Math.round(from + (to - from) * p));
                if (p < 1 && el._k === key) requestAnimationFrame(f);
            })();
        }

        function show(i) {
            scenes.forEach((s, j) => {
                s.classList.remove('hiw-active');
                if (j === i) { void s.offsetWidth; s.classList.add('hiw-active'); }
            });
            if (cap) cap.textContent = CAPS[i];
            st.cur = i;

            const buyBtn = stageRef.current.querySelector('#hiw-buy');
            if (buyBtn) { buyBtn.textContent = 'Buy'; buyBtn.classList.remove('hiw-res'); }

            if (i === 1) {
                setTimeout(() => {
                    if (st.cur === 1 && buyBtn) { buyBtn.textContent = 'Reserved ✓'; buyBtn.classList.add('hiw-res'); }
                }, 2800);
                const t1 = stageRef.current.querySelector('#hiw-t1');
                if (t1) { t1.textContent = '05:00'; setTimeout(() => { if (st.cur === 1) count(t1, 300, 296, 3400, mm); }, 2600); }
            }
            if (i === 2) {
                const t2 = stageRef.current.querySelector('#hiw-t2');
                if (t2) count(t2, 4, 0, 4000, mm);
            }

            try {
                if (st.narr && window.speechSynthesis) {
                    speechSynthesis.cancel();
                    speechSynthesis.speak(new SpeechSynthesisUtterance(CAPS[i]));
                }
            } catch (_) {}
        }

        function tick(now) {
            const d = now - st.last; st.last = now;
            if (st.playing) {
                st.t += d;
                if (st.t >= T) { st.t = T - 1; st.playing = false; if (pp) pp.textContent = '▶ Play'; }
            }
            const i = Math.min(N - 1, Math.floor(st.t / D));
            if (i !== st.cur) show(i);
            if (fill) fill.style.width = (st.t / T * 100) + '%';
            st.rafId = requestAnimationFrame(tick);
        }

        st.rafId = requestAnimationFrame(tick);

        // Controls
        if (pp) {
            pp.onclick = () => {
                if (st.t >= T - 1) { st.t = 0; st.cur = -1; }
                st.playing = !st.playing;
                pp.textContent = st.playing ? '⏸ Pause' : '▶ Play';
            };
        }

        const rpBtn = stageRef.current.querySelector('#hiw-rp');
        if (rpBtn) {
            rpBtn.onclick = () => { st.t = 0; st.cur = -1; st.playing = true; if (pp) pp.textContent = '⏸ Pause'; };
        }

        const bar = barRef.current;
        if (bar) {
            bar.onclick = (e) => {
                const r = bar.getBoundingClientRect();
                st.t = Math.floor((e.clientX - r.left) / r.width * N) * D;
                st.cur = -1;
            };
        }

        const nr = nrRef.current;
        if (nr) {
            nr.onclick = () => {
                st.narr = !st.narr;
                nr.textContent = st.narr ? '🔊 Narration on' : '🔇 Narration off';
                try { speechSynthesis.cancel(); if (st.narr) st.cur = -1; } catch (_) {}
            };
        }

        return () => {
            if (st.rafId) cancelAnimationFrame(st.rafId);
            try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (_) {}
        };
    }, []);

    return (
        <div className="hiw-wrap">
            <div className="hiw-stage" ref={stageRef}>

                {/* Scene 0 – intro */}
                <div className="hiw-scene">
                    <h2>Premium second-hand finds</h2>
                    <p className="hiw-sub">Pre-loved laptops, phones, tablets and headphones, given a new life.</p>
                    <div className="hiw-row">
                        <div className="hiw-card">💻</div>
                        <div className="hiw-card">📱</div>
                        <div className="hiw-card">🖥</div>
                        <div className="hiw-card">🎧</div>
                    </div>
                </div>

                {/* Scene 1 – reservation */}
                <div className="hiw-scene">
                    <div className="hiw-cart">🛒<i>1</i></div>
                    <h2 className="hiw-fade">Found something you love?</h2>
                    <div className="hiw-prod hiw-fade" style={{ animationDelay: '.5s' }}>
                        <div className="hiw-img">💻</div>
                        <div>
                            <b>Pre-owned laptop</b>
                            <small>Pre-loved · Checked</small>
                            <span className="hiw-btn" id="hiw-buy">Buy</span>
                        </div>
                        <span className="hiw-cursor">👆</span>
                    </div>
                    <div className="hiw-timer hiw-fade" style={{ animationDelay: '0s' }}>
                        <svg viewBox="0 0 100 100">
                            <circle className="hiw-bg" cx="50" cy="50" r="45" />
                            <circle className="hiw-fg hiw-fg-a" cx="50" cy="50" r="45" />
                        </svg>
                        <span id="hiw-t1">05:00</span>
                    </div>
                    <p className="hiw-sub hiw-fade" style={{ animationDelay: '0s' }}>
                        Click Buy and it's reserved in your cart for exactly five minutes.
                    </p>
                </div>

                {/* Scene 2 – expired */}
                <div className="hiw-scene">
                    <h2 className="hiw-fade">Didn't finish checkout in time?</h2>
                    <div className="hiw-timer">
                        <svg viewBox="0 0 100 100">
                            <circle className="hiw-bg" cx="50" cy="50" r="45" />
                            <circle className="hiw-fg hiw-fg-b" cx="50" cy="50" r="45" />
                        </svg>
                        <span id="hiw-t2">00:04</span>
                    </div>
                    <div className="hiw-back">
                        <span className="hiw-img">💻</span>
                        <div style={{ textAlign: 'left' }}>
                            <b>Pre-owned laptop</b><br />
                            <span className="hiw-tag">Back in stock</span>
                        </div>
                    </div>
                    <p className="hiw-sub hiw-fade" style={{ animationDelay: '0s' }}>
                        No worries — the item safely returns for others.
                    </p>
                </div>

                {/* Scene 3 – confidence */}
                <div className="hiw-scene">
                    <h2 className="hiw-fade">Shop with confidence</h2>
                    <div className="hiw-checks">
                        <span className="hiw-chk">Every item thoroughly checked</span>
                        <span className="hiw-chk">Visible countdown</span>
                        <span className="hiw-chk">Quick checkout</span>
                    </div>
                    <span className="hiw-pulse hiw-btn" style={{ opacity: 0, fontSize: '1rem', padding: '12px 32px' }}>
                        Start shopping
                    </span>
                </div>
            </div>

            {/* Progress bar */}
            <div className="hiw-bar" ref={barRef} id="hiw-bar">
                <div ref={fillRef} id="hiw-fill" />
            </div>

            {/* Controls */}
            <div className="hiw-ctrl">
                <button className="hiw-cbtn" ref={ppRef} id="hiw-pp">⏸ Pause</button>
                <button className="hiw-cbtn" id="hiw-rp">↺ Replay</button>
                <button className="hiw-cbtn" ref={nrRef} id="hiw-nr">🔇 Narration off</button>
                <div className="hiw-cap" ref={capRef} />
            </div>
        </div>
    );
}
