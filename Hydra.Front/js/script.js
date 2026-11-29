// ===== Logo/header: ajusta destino e some com Login/Cadastre-se para quem já está logado =====
(function () {
  const homeLink = document.getElementById('hydroHomeLink');
  const loginBtn = document.getElementById('hydroLoginBtn');
  const signupBtn = document.getElementById('hydroSignupBtn');
  if (!window.hydraApi) return;

  window.hydraSessao()
    .then(({ usuario }) => {
      // Cada cargo tem uma "casa" diferente: mandar todo mundo para o
      // Estoque levava quem só opera o caixa a uma tela que a guarda dela
      // recusa.
      if (homeLink) homeLink.setAttribute('href', window.hydraHomePorPermissao(usuario));
      if (loginBtn) loginBtn.remove();
      if (signupBtn) signupBtn.remove();
      document.getElementById('hydroLoginBtnMobile')?.remove();
      document.getElementById('hydroSignupBtnMobile')?.remove();
    })
    .catch(() => { });
})();

// ===== Mobile menu toggle =====
const hamburger = document.getElementById('hamburger');
const nav = document.getElementById('nav');

function setMenuAberto(aberto) {
  nav.classList.toggle('is-open', aberto);
  hamburger.setAttribute('aria-expanded', String(aberto));
  hamburger.setAttribute('aria-label', aberto ? 'Fechar menu' : 'Abrir menu');
}

hamburger.addEventListener('click', () => {
  setMenuAberto(!nav.classList.contains('is-open'));
});

// Fecha com Esc e ao tocar fora do cabeçalho.
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && nav.classList.contains('is-open')) {
    setMenuAberto(false);
    hamburger.focus();
  }
});
document.addEventListener('click', (event) => {
  if (nav.classList.contains('is-open') && !event.target.closest('.header')) {
    setMenuAberto(false);
  }
});

// ===== Links internos (#secao): rolagem suave + destaque imediato no menu =====
const navLinks = document.querySelectorAll('[data-nav-link]');
const menosMovimento = window.matchMedia('(prefers-reduced-motion: reduce)');

document.querySelectorAll('a[href^="#"]').forEach(link => {
  link.addEventListener('click', (e) => {
    const targetId = link.getAttribute('href');
    if (targetId.length < 2) return;
    const target = document.querySelector(targetId);
    if (!target) return;

    e.preventDefault();

    // instant visual feedback, scroll spy will keep it in sync afterwards
    if (link.hasAttribute('data-nav-link')) {
      navLinks.forEach(l => l.classList.remove('nav__link--active'));
      link.classList.add('nav__link--active');
    }

    target.scrollIntoView({ behavior: menosMovimento.matches ? 'auto' : 'smooth', block: 'start' });

    // O foco vai junto para a seção: quem usa teclado ou leitor de tela
    // continua a partir dela, e não do menu lá em cima.
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });

    setMenuAberto(false);
  });
});

// ===== FAQ accordion =====
// Uma pergunta aberta por vez. aria-expanded diz ao leitor de tela se a
// resposta está visível; o "+" gira e vira "×" quando ela abre (CSS).
const accordionItems = document.querySelectorAll('.accordion__item');

function definirPergunta(item, aberta) {
  item.classList.toggle('is-open', aberta);
  item.querySelector('.accordion__trigger').setAttribute('aria-expanded', String(aberta));
}

accordionItems.forEach(item => {
  const trigger = item.querySelector('.accordion__trigger');
  trigger.addEventListener('click', () => {
    const abrir = !item.classList.contains('is-open');
    accordionItems.forEach(i => definirPergunta(i, false));
    if (abrir) definirPergunta(item, true);
  });
});

// ===== Scroll Spy: keeps the matching nav item highlighted while scrolling =====
const spySections = ['home', 'recursos', 'planos', 'contato', 'termos']
  .map(id => document.getElementById(id))
  .filter(Boolean);

const spyObserver = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      const id = entry.target.getAttribute('id');
      navLinks.forEach(link => {
        link.classList.toggle('nav__link--active', link.getAttribute('href') === `#${id}`);
      });
    }
  });
}, { rootMargin: '-45% 0px -50% 0px', threshold: 0 });

spySections.forEach(section => spyObserver.observe(section));


