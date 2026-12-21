// cadence-databases — AGPL-3.0-or-later
// « Jouer avec » : Cadence's Play-along, as it is, on a setting of the tune page.
//
// The view is Cadence's (vendor/cadence-embed/TuneAnalyser/play-along-embed/, see SOURCE.md there):
// through the microphone, its score follows what is played, with its bar (the follower's state,
// the tempo, the latency) and the version of the tune that fits better. It comes in an iframe of
// this same site, created by the tap that turns it on, in place of the setting's score; its own
// « full page » button makes the frame fill the window, and back. One at a time on the page: the
// microphone. Messages, same origin only, both ways (src/playAlongEmbed/main.tsx in the patch):
//   frame → page  { type: 'cadence-play-along-ready' }           → the page sends its theme, then the tune
//   page → frame  { type: 'cadence-theme', theme }
//   page → frame  { type: 'cadence-play-along', versions, index, page }
//   frame → page  { type: 'cadence-play-along-height', px }      the height the view wants, score whole
//   frame → page  { type: 'cadence-play-along-page', on }        its full page entered or left
//   frame → page  { type: 'cadence-play-along-version', index }  « Afficher » on the version offered
//   page → frame  { type: 'cadence-play-along-leave-page' }      Escape in this page, while full page
//   page → frame  { type: 'cadence-play-along-stop' }            turned off: let go of the microphone
//   frame → page  { type: 'cadence-play-along-stopped' }         done: the frame can go
import { getLang, t } from './i18n.js';
import { currentTheme } from './listen.js';

const EMBED = 'vendor/cadence-embed/TuneAnalyser/play-along-embed/';

/** The one running: { sec, frame, stop }, or null. */
let active = null;

export const isPlayingAlong = (sec) => !!active && (!sec || active.sec === sec);

/** Stops the one running, if any. */
export function stopPlayAlong() {
  active?.stop();
}

/** The room under the header, the setting's tabs and its bar: the view never taller, its bar in sight. */
function room(sec) {
  const header = document.querySelector('.site-header')?.getBoundingClientRect().bottom || 0;
  const tabs = sec.querySelector('.tabs')?.offsetHeight || 0;
  const bar = sec.querySelector('.sheet-bar')?.offsetHeight || 0;
  return Math.max(240, window.innerHeight - Math.max(0, header) - tabs - bar - 16);
}

/**
 * Cadence's Play-along in the setting `sec`, in place of its score.
 * versions: every setting of the tune (ABC), in the page's order; index: this one's.
 * onVersion(i): the version offered was chosen — the page opens the Play-along on that setting.
 * page: open on the full page at once (the version changed while on it).
 * onChange(): called when it starts and when it stops, for the page's buttons.
 */
export function startPlayAlong(sec, { versions, index, page = false, onVersion, onChange }) {
  stopPlayAlong();
  const panel = sec.querySelector('.sheet-panel');
  const frame = document.createElement('iframe');
  frame.className = 'play-along-frame no-print';
  const dark = getComputedStyle(document.documentElement).colorScheme.includes('dark');
  frame.src = `${EMBED}?${new URLSearchParams({ lang: getLang() === 'fr' ? 'fr' : 'en', theme: dark ? 'dark' : 'light' })}`;
  frame.title = t('playAlong.frameTitle');
  frame.allow = 'microphone; autoplay';
  let wanted = 0;
  const size = () => { frame.style.height = `${Math.round(wanted ? Math.min(wanted, room(sec)) : room(sec))}px`; };
  size();

  /** The setting under the header, its tabs above the view, its bar at the bottom of the screen. */
  function place() {
    const header = document.querySelector('.site-header')?.offsetHeight || 0;
    window.scrollTo({ top: window.scrollY + sec.getBoundingClientRect().top - header - 4, behavior: 'auto' });
  }
  const post = (msg) => frame.contentWindow?.postMessage(msg, location.origin);
  const setPage = (on) => {
    frame.classList.toggle('full', on);
    document.documentElement.classList.toggle('play-along-full', on);
    if (on) frame.focus();
  };
  const onMessage = (e) => {
    if (e.source !== frame.contentWindow || e.origin !== location.origin) return;
    const msg = e.data || {};
    if (msg.type === 'cadence-play-along-ready') {
      post({ type: 'cadence-theme', theme: currentTheme() });
      post({ type: 'cadence-play-along', versions, index, page });
    } else if (msg.type === 'cadence-play-along-height' && msg.px > 120) {
      // (under that, the view has not drawn its score yet: the frame shrunk to it would scroll the page back up)
      const first = !wanted;
      wanted = msg.px;
      size();
      if (first) place(); // the view drawn: under the header again, whatever its loading moved
    } else if (msg.type === 'cadence-play-along-page') {
      setPage(!!msg.on);
    } else if (msg.type === 'cadence-play-along-version' && Number.isInteger(msg.index)) {
      onVersion?.(msg.index, frame.classList.contains('full'));
    }
  };
  const onKey = (e) => { if (e.key === 'Escape' && frame.classList.contains('full')) post({ type: 'cadence-play-along-leave-page' }); };
  window.addEventListener('message', onMessage);
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', size);

  sec.classList.add('playing-along');
  panel.append(frame);
  place();

  const me = {
    sec,
    frame,
    stop() {
      if (active !== me) return;
      active = null;
      window.removeEventListener('message', onMessage);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', size);
      setPage(false);
      // The score is back at once; the frame goes once it has let go of the microphone. Taken out
      // straight away, a phone's browser could keep the microphone open until it collects the frame.
      frame.hidden = true;
      const gone = () => { window.removeEventListener('message', onStopped); clearTimeout(late); frame.remove(); };
      const onStopped = (e) => {
        if (e.source === frame.contentWindow && e.origin === location.origin && e.data?.type === 'cadence-play-along-stopped') gone();
      };
      const late = setTimeout(gone, 1000); // a frame that does not answer (still loading) goes anyway
      window.addEventListener('message', onStopped);
      post({ type: 'cadence-play-along-stop' });
      sec.classList.remove('playing-along');
      onChange?.();
    },
  };
  active = me;
  onChange?.();
  return me;
}
