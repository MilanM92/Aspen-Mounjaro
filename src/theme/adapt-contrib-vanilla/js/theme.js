import Adapt from 'core/js/adapt';
import ThemePageView from './themePageView';
import ThemeArticleView from './themeArticleView';
import ThemeBlockView from './themeBlockView';
import ThemeComponentView from './themeComponentView';
import ThemeView from './themeView';

class Theme extends Backbone.Controller {

  initialize() {
    this.listenTo(Adapt, {
      'app:dataReady': this.onDataReady,
      'pageView:postRender articleView:postRender blockView:postRender componentView:postRender': this.onPostRender
    });
    this.setUpZoom();
    this.setUpTables();
    this.setUpPhotoBackdrops();
    this.setUpOrphans();
  }

  // MOUNJARO (RT 1299515 follow-up): no single word alone on the last line of a paragraph. The last two words of every
  // paragraph (a block element's text, or a run of text ended by <br>) are joined with a non-breaking space, so they
  // wrap together. Works in every browser (CSS text-wrap: pretty does not in Firefox) and for any text added later.
  // Left alone: paragraphs under 3 words, table headers (two-line headers are intended), and long pairs, which could
  // overflow a narrow box (over 22 characters in a table cell, over 32 elsewhere).
  setUpOrphans() {
    const SKIP = 'script, style, svg, code, pre, textarea, input, select, th, .nav, .aria-label, [contenteditable]';
    const INLINE = /^(A|ABBR|B|BDI|BDO|CITE|DFN|EM|I|KBD|MARK|Q|S|SAMP|SMALL|STRONG|SUB|SUP|TIME|U|VAR|WBR)$/;
    const isBlock = el => !INLINE.test(el.tagName) && (el.tagName !== 'SPAN' || !/^inline/.test(getComputedStyle(el).display));
    const glue = nodes => {
      const words = nodes.map(n => n.data).join('').trim().split(/\s+/);
      if (words.length < 3) return;
      const pair = words.slice(-2).join(' ');
      if (pair.length > (nodes[0].parentElement.closest('td') ? 22 : 32)) return;
      // the last whitespace before the last word; if it is already a non-breaking space, the paragraph is done
      let seenWord = false;
      for (let i = nodes.length - 1; i >= 0; i--) {
        const d = nodes[i].data;
        for (let j = d.length - 1; j >= 0; j--) {
          if (/\S/.test(d[j]) && d[j] !== ' ') { seenWord = true; continue; }
          if (!seenWord) continue; // trailing whitespace
          if (d[j] === ' ') return;
          nodes[i].data = d.slice(0, j) + ' ' + d.slice(j + 1);
          return;
        }
      }
    };
    const paragraphs = root => {
      let run = [];
      const flush = () => { if (run.length) glue(run); run = []; };
      const walk = node => {
        for (const child of node.childNodes) {
          if (child.nodeType === 3) { run.push(child); continue; }
          if (child.nodeType !== 1 || child.matches(SKIP)) continue;
          if (child.tagName === 'BR' || child.tagName === 'IMG') { flush(); continue; }
          if (isBlock(child)) { flush(); paragraphs(child); continue; }
          walk(child);
        }
      };
      walk(root);
      flush();
    };
    let timer;
    const run = () => { clearTimeout(timer); timer = setTimeout(() => paragraphs(document.getElementById('app') || document.body), 100); };
    new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
  }

  // MOUNJARO: picture fronts of flippers and single flip cards are shown whole (object-fit: contain), whatever the
  // height of the box (on phones the box grows with the slide text). The space around the picture is filled with a
  // blurred copy of the same picture: the image url is handed to CSS as --mj-photo (see mounjaro.less, "Photo backdrops").
  setUpPhotoBackdrops() {
    const sel = [
      '.flipper-item-img', // flippers (Pathophysiology, Module 2 intro, Module 3 safety)
      '.flipcard__item-frontImage' // flip cards (card rows, single cards)
    ].join(', ');
    const tag = () => document.querySelectorAll(sel).forEach(img => {
      const holder = img.parentElement;
      if (!holder || !img.currentSrc && !img.src) return;
      // (user, 2026-12-10) figures (diagrams on white, fig_*) get a plain white surround instead of a blurred copy
      if (/\/fig_[^/]*$/.test(img.getAttribute('src'))) { holder.classList.add('mj-figure-holder'); return; }
      const url = `url("${img.getAttribute('src')}")`;
      if (holder.style.getPropertyValue('--mj-photo') !== url) {
        holder.style.setProperty('--mj-photo', url);
        holder.classList.add('mj-photo-backdrop');
        if (getComputedStyle(holder).position === 'static') holder.classList.add('mj-photo-backdrop--rel');
      }
    });
    new MutationObserver(tag).observe(document.body, { childList: true, subtree: true });

    // Photo card rows are 3:2 like their pictures; when a card's back text needs more room (narrow screens, long text),
    // every card in that row grows to the height of the longest back (the picture stays whole, see above).
    // (RT 1304247) room left under the back text of a flip card, so it never needs the scrollbar
    const CARD_SLACK = 16;
    const fitRows = () => document.querySelectorAll('.mj-cards-3, .mj-cards-2').forEach(comp => {
      const items = [...comp.querySelectorAll('.flipcard__item')];
      if (!items.length || !items[0].offsetWidth) return;
      items.forEach(it => it.style.removeProperty('min-height'));
      // content height of a back: first child's top to last child's bottom (+ padding); the text is centred, so an
      // overflow spills over the top as well and scrollHeight would only count half of it
      const need = Math.max(...items.map(it => {
        const back = it.querySelector('.flipcard__item-back');
        const kids = back ? [...back.children].filter(k => k.offsetHeight) : [];
        if (!kids.length) return 0;
        const cs = getComputedStyle(back);
        const top = Math.min(...kids.map(k => k.offsetTop - parseFloat(getComputedStyle(k).marginTop)));
        const bottom = Math.max(...kids.map(k => k.offsetTop + k.offsetHeight + parseFloat(getComputedStyle(k).marginBottom)));
        // + CARD_SLACK: sized to the exact pixel, another browser/zoom/font rendering 1–2px taller showed a scrollbar
        const content = bottom - top + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + CARD_SLACK;
        return content > back.clientHeight ? content + (it.offsetHeight - back.clientHeight) : 0;
      }));
      if (need) items.forEach(it => it.style.setProperty('min-height', Math.ceil(need) + 'px', 'important'));
    });
    // Picture interactions ("Select the picture below until you have seen all the information", .mj-photo-card):
    // the card takes the shape of its photo, so the photo covers the whole card without being cut. Only when a text
    // slide needs more height (mostly on phones) is the card taller; the photo backdrop then fills the extra room.
    const isPhone = () => window.matchMedia('(max-width: 760px)').matches;
    const fitPhotoCards = () => document.querySelectorAll('.mj-photo-card').forEach(comp => {
      const img = comp.querySelector('.flipper-item-img, .flipcard__item-frontImage');
      if (!img || !img.naturalWidth || !comp.offsetWidth) return;
      const isFlipper = comp.classList.contains('flipper');
      if (isFlipper && isPhone()) return; // phones: fitFlippersPhone
      const boxes = isFlipper ? [comp.querySelector('.flipper-container'), ...comp.querySelectorAll('.flipper-item')] : [...comp.querySelectorAll('.flipcard__item')];
      // layout width (unaffected by the flip rotation) of the box the photo sits in: a flipper's sides are inset from
      // its container, so the container width gave a card 12–16px taller than the photo (a thin blurred band)
      const width = (isFlipper ? comp.querySelector('.flipper-item') : boxes[0]).offsetWidth;
      if (!width) return;
      const photoH = width * img.naturalHeight / img.naturalWidth;
      // height the text needs: flipper text slides measured at their natural height; flip card back from its children
      let textH = 0;
      if (isFlipper) {
        const slides = [...comp.querySelectorAll('.flipper-item:not(.nth-child-0)')];
        slides.forEach(s => s.style.setProperty('height', 'auto', 'important'));
        textH = Math.max(0, ...slides.map(s => s.scrollHeight));
      } else {
        const back = comp.querySelector('.flipcard__item-back');
        const kids = back ? [...back.children].filter(k => k.offsetHeight) : [];
        if (kids.length) {
          const cs = getComputedStyle(back);
          textH = Math.max(...kids.map(k => k.offsetTop + k.offsetHeight)) - Math.min(...kids.map(k => k.offsetTop)) + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + CARD_SLACK;
        }
      }
      const h = Math.round(Math.max(photoH, textH));
      boxes.forEach(b => { b.style.setProperty('height', h + 'px', 'important'); b.style.setProperty('max-height', 'none', 'important'); });
    });
    // (user, 2026-12-10) no thin blurred band around any photo: when its box has nearly the photo's shape (within 8%,
    // e.g. a card row grown a few px for its back text) the photo fills the box; only a bigger difference keeps the
    // whole photo on its blurred backdrop
    const fillPhotos = () => document.querySelectorAll('.mj-photo-backdrop').forEach(holder => {
      const img = holder.querySelector(':scope > img');
      if (!img || !img.naturalWidth || !holder.offsetWidth || !holder.offsetHeight) return;
      const nat = img.naturalWidth / img.naturalHeight, box = holder.offsetWidth / holder.offsetHeight;
      holder.classList.toggle('mj-photo-fill', Math.max(nat, box) / Math.min(nat, box) <= 1.08);
    });
    // Phones: every side of a flipper gets its own height and the card follows the side that is shown. The picture
    // side is exactly as tall as its picture (so the photo fills it: no bands, no blank space); a text or figure side
    // is as tall as its content plus the button (before, all sides shared one height fixed when the page loaded, so
    // photos floated in large blurred areas and figure captions ran under the COMPLETE button).
    const fitFlippersPhone = () => {
      if (!isPhone()) return;
      document.querySelectorAll('.component.flipper').forEach(comp => {
        const cont = comp.querySelector('.flipper-container');
        if (!cont || !cont.offsetWidth) return;
        // layout width (offsetWidth): a side caught mid-flip is turned edge-on, so its on-screen width is only a few px
        const width = (comp.querySelector('.flipper-item') || cont).offsetWidth;
        const items = [...comp.querySelectorAll('.flipper-item')];
        const heights = items.map(it => {
          const img = it.classList.contains('nth-child-0') && it.querySelector('.flipper-item-img');
          if (img) return img.naturalWidth ? Math.round(width * img.naturalHeight / img.naturalWidth) : 0;
          it.style.setProperty('height', 'auto', 'important');
          return Math.ceil(it.scrollHeight);
        });
        items.forEach((it, i) => {
          if (heights[i]) it.style.setProperty('height', heights[i] + 'px', 'important');
          it.style.setProperty('max-height', 'none', 'important');
        });
        const active = items.findIndex(it => it.classList.contains('state-1'));
        const h = heights[active] || Math.max(...heights);
        cont.style.setProperty('height', h + 'px', 'important');
        cont.style.setProperty('max-height', 'none', 'important');
        comp.classList.add('mj-flipper-phonefit');
      });
    };
    // RT 1297578: text sliders get a marker at every stop of the track, so it is clear where to drag to. The thumb of the
    // range input is 25px wide (theme): stop i sits at 12.5px + (width − 25px) · i / (stops − 1).
    const markSliders = () => document.querySelectorAll('.mj-slider-text .slideritems__slider').forEach(sl => {
      const input = sl.querySelector('input[type=range]');
      if (!input || sl.querySelector('.mj-slider-marks')) return;
      const stops = (+input.max || 0) + 1;
      if (stops < 2) return;
      const marks = document.createElement('span');
      marks.className = 'mj-slider-marks';
      marks.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < stops; i++) {
        const m = document.createElement('span');
        m.style.left = `calc(11px + (100% - 22px) * ${i / (stops - 1)})`; // 22px handle (mounjaro.less)
        marks.appendChild(m);
      }
      input.insertAdjacentElement('afterend', marks);
    });
    // blue fill of the slider track up to the handle (mounjaro.less: --mj-p, 0…1)
    const fillSlider = input => { const max = +input.max || 1; input.style.setProperty('--mj-p', String(((+input.value || 0) - (+input.min || 0)) / (max - (+input.min || 0)))); };
    const fillSliders = () => document.querySelectorAll('.slideritems__slider-input').forEach(fillSlider);
    ['input', 'change'].forEach(ev => document.addEventListener(ev, e => { if (e.target.matches && e.target.matches('.slideritems__slider-input')) fillSlider(e.target); }, true));
    const fitAll = () => { fitRows(); fitPhotoCards(); fitFlippersPhone(); markSliders(); fillSliders(); fillPhotos(); };
    document.addEventListener('load', e => { if (e.target.closest && e.target.closest('.mj-photo-card, .flipper')) fitAll(); }, true);
    let timer;
    const later = () => { clearTimeout(timer); timer = setTimeout(fitAll, 150); };
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
    // a flipper side changes (state-1 moves to the next item): resize the card on phones
    new MutationObserver(list => {
      if (isPhone() && list.some(m => m.target.classList && m.target.classList.contains('flipper-item'))) later();
    }).observe(document.body, { attributes: true, attributeFilter: ['class'], subtree: true });
    window.addEventListener('resize', later);
  }

  // MOUNJARO: tables written into text component bodies (see _work/mounjaro/build_course.js).
  // - .mj-coltoggle checkboxes show/hide the table column with the same data-col (collapsible columns)
  // - .mj-rtable__btn reveals the value in its row (complication prevalence table)
  setUpTables() {
    $(document)
      .on('change', '.mj-coltoggle input[data-col]', e => {
        const input = e.currentTarget;
        const $table = $(input).closest('.component__body, .component__inner').find('table.mj-ctable').first();
        $table.find(`[data-col="${input.getAttribute('data-col')}"]`).toggleClass('is-col-hidden', !input.checked);
      })
      .on('click', '.mj-rtable__btn', e => {
        const $row = $(e.currentTarget).closest('tr');
        $row.addClass('is-revealed');
        e.currentTarget.setAttribute('aria-expanded', 'true');
      });
  }

  // EMLA (RT 1279982): images in a component with the class "rt-zoomable" open full size in a layer
  // over the page; clicking the layer (or pressing Esc) closes it again.
  setUpZoom() {
    const selector = '.rt-zoomable .graphic__image-container img';
    const close = () => {
      const $layer = $('.rt-zoom-layer');
      if (!$layer.length) return;
      const opener = $layer.data('opener');
      $layer.remove();
      $('html').removeClass('rt-zoom-open');
      if (opener) opener.focus();
    };
    const open = img => {
      close();
      const $layer = $(`<div class="rt-zoom-layer" role="dialog" aria-modal="true" aria-label="${img.alt || 'Image'}" tabindex="-1">
        <img class="rt-zoom-layer__img" alt="${img.alt || ''}">
        <span class="rt-zoom-layer__hint" aria-hidden="true">Click to close</span>
      </div>`);
      $layer.find('img').attr('src', img.currentSrc || img.src);
      $layer.data('opener', img);
      $('body').append($layer);
      $('html').addClass('rt-zoom-open');
      $layer.trigger('focus');
    };
    $(document)
      .on('click', selector, e => open(e.currentTarget))
      .on('keydown', selector, e => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        open(e.currentTarget);
      })
      .on('click', '.rt-zoom-layer', close)
      .on('keydown', e => { if (e.key === 'Escape') close(); });
    // RT 1297565: the figures on flipper slides (Pathophysiology) are shown small and open large on a click. Caught in
    // the capture phase, so the click enlarges the figure instead of turning the card to its next side.
    const figSel = '.flipper-item-body img.mj-flipper-fig';
    const onFig = e => {
      const img = e.target.closest && e.target.closest(figSel);
      if (!img) return;
      if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      e.stopPropagation();
      open(img);
    };
    document.addEventListener('click', onFig, true);
    document.addEventListener('keydown', onFig, true);
    // keyboard access: the image is (re)rendered by React after postRender and revealed later by trickle,
    // so tag it whenever it appears in the page
    const tag = () => $(selector + ', ' + figSel).not('[role=button]').attr({ tabindex: 0, role: 'button', 'aria-label': 'Enlarge image' });
    new MutationObserver(tag).observe(document.body, { childList: true, subtree: true });
    this.listenTo(Adapt, 'router:location', close);
  }

  onDataReady() {
    $('html').addClass(Adapt.course.get('_courseStyle'));
  }

  onPostRender(view) {
    const viewModel = view.model;
    const theme = viewModel.get('_vanilla');
    if (!theme) return;
    const model = new Backbone.Model(theme);
    const el = view.$el;
    switch (viewModel.get('_type')) {
      case 'page':
        new ThemePageView({ model, el });
        break;
      case 'article':
        new ThemeArticleView({ model, el });
        break;
      case 'block':
        new ThemeBlockView({ model, el });
        break;
      case 'component':
        new ThemeComponentView({ model, el });
        break;
      default:
        new ThemeView({ model, el });
    }
  }

}

export default new Theme();
