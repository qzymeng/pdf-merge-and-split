(() => {
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];

  const header = $('.site-header');
  const progress = $('#scrollProgress');
  const menuToggle = $('#menuToggle');
  const siteNav = $('#siteNav');

  const onScroll = () => {
    const y = window.scrollY;
    header?.classList.toggle('scrolled', y > 16);
    const doc = document.documentElement;
    const max = doc.scrollHeight - doc.clientHeight;
    if (progress) progress.style.width = `${max > 0 ? (y / max) * 100 : 0}%`;
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  menuToggle?.addEventListener('click', () => {
    const open = menuToggle.getAttribute('aria-expanded') !== 'true';
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? '关闭导航菜单' : '打开导航菜单');
    siteNav?.classList.toggle('open', open);
    document.body.classList.toggle('menu-open', open);
  });

  $$('#siteNav a').forEach(link => link.addEventListener('click', () => {
    menuToggle?.setAttribute('aria-expanded', 'false');
    siteNav?.classList.remove('open');
    document.body.classList.remove('menu-open');
  }));

  const revealObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('visible');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.13, rootMargin: '0px 0px -25px' });

  $$('.reveal').forEach((el) => {
    const delay = el.dataset.delay;
    if (delay) el.style.setProperty('--delay', `${delay}ms`);
    revealObserver.observe(el);
  });

  $$('.faq-item button').forEach(button => {
    button.addEventListener('click', () => {
      const item = button.closest('.faq-item');
      const open = !item.classList.contains('active');
      $$('.faq-item').forEach(other => {
        other.classList.remove('active');
        $('button', other)?.setAttribute('aria-expanded', 'false');
      });
      if (open) {
        item.classList.add('active');
        button.setAttribute('aria-expanded', 'true');
      }
    });
  });

  const productWindow = $('#productWindow');
  const productStage = $('.product-stage');
  if (productWindow && productStage && matchMedia('(pointer:fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    productStage.addEventListener('pointermove', (event) => {
      const rect = productStage.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - .5;
      const y = (event.clientY - rect.top) / rect.height - .5;
      productWindow.style.transform = `rotateY(${x * 5 - 4}deg) rotateX(${y * -4 + 1.2}deg) translate3d(${x * 5}px, ${y * 5}px, 0)`;
    });
    productStage.addEventListener('pointerleave', () => {
      productWindow.style.transform = 'rotateY(-4deg) rotateX(1.2deg)';
    });
  }

  $$('.tilt-card').forEach(card => {
    if (!matchMedia('(pointer:fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    card.addEventListener('pointermove', (event) => {
      const rect = card.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - .5;
      const y = (event.clientY - rect.top) / rect.height - .5;
      card.style.transform = `perspective(900px) rotateX(${y * -2.5}deg) rotateY(${x * 2.5}deg) translateY(-3px)`;
    });
    card.addEventListener('pointerleave', () => { card.style.transform = ''; });
  });

  const fileBoard = $('#fileBoard');
  const toast = $('#demoToast');
  const selectedCount = $('#selectedCount');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (fileBoard && !reducedMotion) {
    const demo = async () => {
      const cards = $$('.pdf-card', fileBoard);
      if (cards.length < 3) return;
      const target = cards[1];
      target.classList.add('is-moving');
      await wait(850);
      fileBoard.insertBefore(target, cards[0]);
      target.classList.remove('is-moving');
      await wait(700);
      toast?.classList.add('show');
      await wait(1450);
      toast?.classList.remove('show');
      await wait(1000);
      const currentCards = $$('.pdf-card', fileBoard);
      const invoice = currentCards.find(card => card.dataset.card === 'invoice');
      if (invoice) fileBoard.insertBefore(invoice, $('.add-card', fileBoard));
      if (selectedCount) selectedCount.textContent = '2';
    };
    setTimeout(() => {
      demo();
      setInterval(demo, 6200);
    }, 1800);
  }

  function wait(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

  $('#currentYear').textContent = String(new Date().getFullYear());
})();
