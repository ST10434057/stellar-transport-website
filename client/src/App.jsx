import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gallery from './gallery.json';

const CONTACT = {
  phoneDisplay: '+27 11 452 9958',
  phoneLink: '+27114529958',
  email: 'sangi@stellartrans.co.za'
};

const VALERIO_CONTACT = {
  email: 'valerio@stellartrans.co.za'
};

const GENERAL_CONTACT = {
  phoneDisplay: '+27 11 452 9958',
  phoneLink: '+27114529958',
  website: 'www.stellartrans.co.za'
};

const RECRUITMENT = {
  email: 'recruitment@stellartrans.co.za',
  hours: 'Monday–Friday, 08:00–16:00'
};

const services = [
  {
    number: '01',
    title: 'Dry Bulk Tankers',
    text: 'Purpose-built tanker transport for hazardous and non-hazardous dry bulk products, supported by disciplined loading and delivery procedures.',
    icon: 'bulk'
  },
  {
    number: '02',
    title: 'Auger Bulk Tankers',
    text: 'Controlled discharge solutions for bulk commodities requiring efficient and carefully managed off-loading at customer sites.',
    icon: 'auger'
  },
  {
    number: '03',
    title: 'Bulk Liquid Tankers',
    text: 'Safe road transportation of liquid products using compliant equipment, trained drivers and operational oversight from collection to delivery.',
    icon: 'liquid'
  },
  {
    number: '04',
    title: 'Flatbed Transport',
    text: 'Tri-axle and interlink trailer solutions for specialised, packaged and industrial cargo across local and regional routes.',
    icon: 'flatbed'
  },
  {
    number: '05',
    title: 'Enclosed Box Vehicles',
    text: 'Protected transportation for packaged cargo where security, weather protection and dependable delivery matter.',
    icon: 'box'
  },
  {
    number: '06',
    title: 'Tailored Logistics',
    text: 'Customer-specific transport planning, live communication and operational solutions designed around each product and route.',
    icon: 'route'
  }
];

const safetyPoints = [
  'SQAS-Africa management safety system implemented since 2003',
  'Dangerous-goods trained and competent drivers',
  'Live vehicle tracking, in-cab cameras and front-facing cameras',
  'Preventative maintenance, inspections and daily defect reporting',
  'Purpose-built workshop and wash-bay facilities',
  'Operational communication through collection, transit and delivery'
];

const operatingControls = [
  {
    title: 'Dispatch readiness',
    text: 'Vehicle, route, product and driver requirements are checked before each movement begins.',
    icon: 'clipboard'
  },
  {
    title: 'Live visibility',
    text: 'Tracking and camera systems support timely intervention and regular customer updates.',
    icon: 'tracking'
  },
  {
    title: 'Mechanical support',
    text: 'Preventative maintenance, depot workshops and breakdown support protect fleet availability.',
    icon: 'tools'
  },
  {
    title: 'Safe delivery',
    text: 'Site procedures, trained drivers and controlled off-loading support safe completion.',
    icon: 'shield'
  }
];

const highlights = [
  gallery.find(item => item.src.includes('_DSC5054 1.jpg')),
  gallery.find(item => item.src.includes('_DSC4979.jpg')),
  gallery.find(item => item.src.includes('59d343de-0b86-4681-adbc-4f0804f78bbe.jpg')),
  gallery.find(item => item.src.includes('_DSC4906.jpg')),
  gallery.find(item => item.src.includes('_DSC4945.jpg')),
  gallery.find(item => item.src.includes('_DSC4983.jpg'))
].filter(Boolean);

const categories = ['All', 'Fleet', 'Operations', 'People', 'Facilities'];

function Icon({ name, size = 22 }) {
  const icons = {
    phone: <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />,
    mail: <><path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><polyline points="22,6 12,13 2,6"/></>,
    arrow: <><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></>,
    shield: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>,
    check: <polyline points="20 6 9 17 4 12"/>,
    menu: <><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></>,
    close: <><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></>,
    map: <><polygon points="1 6 8 2 16 6 23 2 23 18 16 22 8 18 1 22 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></>,
    clock: <><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></>,
    location: <><path d="M21 10c0 7-9 12-9 12S3 17 3 10a9 9 0 1 1 18 0z"/><circle cx="12" cy="10" r="3"/></>,
    external: <><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></>,
    clipboard: <><path d="M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3"/><rect x="9" y="3" width="6" height="4" rx="2"/><path d="m9 14 2 2 4-4"/></>,
    tracking: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a8 8 0 1 0-2.2 3"/><path d="M19 19v-4h-4"/></>,
    tools: <><path d="M14.7 6.3a4 4 0 0 0-5-5L7.4 3.6l3 3 2.3-2.3a4 4 0 0 1 2 2z"/><path d="m5 19 6.5-6.5"/><path d="m3 21 2-2"/><path d="m14 14 7 7"/></>,
    bulk: <><path d="M4 8h16l-2 10H6L4 8Z"/><path d="M8 8V4h8v4"/><circle cx="8" cy="20" r="1"/><circle cx="16" cy="20" r="1"/></>,
    auger: <><path d="M4 5h16v5H4z"/><path d="M7 10v9M17 10v9"/><path d="m10 12 4 2-4 2 4 2"/></>,
    liquid: <><path d="M12 2s6 7 6 12a6 6 0 1 1-12 0c0-5 6-12 6-12Z"/><path d="M9 15a3 3 0 0 0 3 3"/></>,
    flatbed: <><path d="M3 15h14l4 3H3z"/><path d="M5 11h12v4H5z"/><circle cx="7" cy="20" r="1"/><circle cx="17" cy="20" r="1"/></>,
    box: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M8 5v14"/></>,
    route: <><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M7 19h4a4 4 0 0 0 4-4v-6a4 4 0 0 1 4-4"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>;
}

function GalleryImage({ image, className = '', eager = false }) {
  const preferredSource = image.preview || image.src;
  const [source, setSource] = useState(preferredSource);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setSource(preferredSource);
    setFailed(false);
  }, [preferredSource]);

  const handleError = () => {
    // The untouched original is intentionally reserved for the click-to-open lightbox.
    // If a preview is missing, show a clear fallback instead of silently loading a huge original.
    setFailed(true);
  };

  if (failed) {
    return <span className={`gallery-image-fallback ${className}`} role="img" aria-label={image.alt}>Image unavailable</span>;
  }

  return (
    <img
      className={className}
      src={source}
      alt={image.alt}
      width={image.width}
      height={image.height}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : 'auto'}
      decoding="async"
      onError={handleError}
    />
  );
}


const TURNSTILE_SCRIPT_ID = 'cloudflare-turnstile-script';

function loadTurnstileScript() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  return new Promise((resolve, reject) => {
    const existing = document.getElementById(TURNSTILE_SCRIPT_ID);
    if (existing) {
      existing.addEventListener('load', () => resolve(window.turnstile), { once: true });
      existing.addEventListener('error', () => reject(new Error('Human verification could not be loaded.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.id = TURNSTILE_SCRIPT_ID;
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => reject(new Error('Human verification could not be loaded.'));
    document.head.appendChild(script);
  });
}

function TurnstileWidget({ siteKey, onToken, onError, resetKey }) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);

  useEffect(() => {
    if (!siteKey || !containerRef.current) return undefined;
    let cancelled = false;

    loadTurnstileScript()
      .then(turnstile => {
        if (cancelled || !turnstile || !containerRef.current) return;
        widgetIdRef.current = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action: 'quote_request',
          theme: 'light',
          size: 'flexible',
          callback: token => onToken(token),
          'expired-callback': () => onToken(''),
          'timeout-callback': () => onToken(''),
          'error-callback': () => {
            onToken('');
            onError('Human verification could not be completed. Please refresh it and try again.');
          }
        });
      })
      .catch(error => onError(error.message));

    return () => {
      cancelled = true;
      if (window.turnstile && widgetIdRef.current !== null) {
        try { window.turnstile.remove(widgetIdRef.current); } catch { /* widget already removed */ }
      }
      widgetIdRef.current = null;
    };
  }, [siteKey, onToken, onError, resetKey]);

  return <div className="turnstile-widget" ref={containerRef} aria-label="Human verification" />;
}

function App() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [selectedService, setSelectedService] = useState('');
  const [activeImage, setActiveImage] = useState(null);
  const [scrolled, setScrolled] = useState(false);
  const [headerHidden, setHeaderHidden] = useState(false);
  const [headerPeek, setHeaderPeek] = useState(false);
  const [galleryCategory, setGalleryCategory] = useState('All');
  const [galleryLimit, setGalleryLimit] = useState(12);

  useEffect(() => {
    const onScroll = () => {
      const awayFromTop = window.scrollY > 24;
      setScrolled(awayFromTop);
      if (window.scrollY <= 28) {
        setHeaderHidden(false);
        setHeaderPeek(false);
      } else if (window.scrollY > 120 && !menuOpen) {
        setHeaderHidden(true);
      }
    };

    const onMouseMove = event => {
      if (window.scrollY <= 28) return;
      if (event.clientY <= 26) {
        setHeaderPeek(true);
      } else if (event.clientY > 150 && !menuOpen) {
        setHeaderPeek(false);
      }
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('mousemove', onMouseMove);
    };
  }, [menuOpen]);

  useEffect(() => {
    document.body.style.overflow = quoteOpen || activeImage ? 'hidden' : '';
    const onKey = event => {
      if (event.key === 'Escape') {
        setQuoteOpen(false);
        setSelectedService('');
        setActiveImage(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [quoteOpen, activeImage]);


  const filteredGallery = useMemo(() => {
    const items = galleryCategory === 'All' ? gallery : gallery.filter(item => item.category === galleryCategory);
    return items.slice(0, galleryLimit);
  }, [galleryCategory, galleryLimit]);

  const navItems = ['About', 'Services', 'Safety', 'Operations', 'Fleet', 'Recruitment', 'Contact'];

  const navigate = id => {
    document.getElementById(id.toLowerCase())?.scrollIntoView({ behavior: 'smooth' });
    setMenuOpen(false);
  };

  const openQuote = (service = '') => {
    setSelectedService(service);
    setQuoteOpen(true);
    setMenuOpen(false);
  };

  const closeQuote = () => {
    setQuoteOpen(false);
    setSelectedService('');
  };

  const changeCategory = category => {
    setGalleryCategory(category);
    setGalleryLimit(12);
  };

  return (
    <div className="site-shell">
      <div
        className={`site-header ${headerHidden && !headerPeek && !menuOpen && !quoteOpen ? 'site-header--hidden' : ''}`}
        onMouseEnter={() => setHeaderPeek(true)}
        onMouseLeave={() => { if (window.scrollY > 120 && !menuOpen) setHeaderPeek(false); }}
      >
        <div className="topbar">
          <div className="container topbar__inner">
            <span>Trading since 2000</span>
            <span className="topbar__divider" />
            <span>Hazardous &amp; non-hazardous transport</span>
            <a href={`tel:${CONTACT.phoneLink}`}><Icon name="phone" size={14}/> Office: {CONTACT.phoneDisplay}</a>
          </div>
        </div>

        <header className={`navbar ${scrolled ? 'navbar--scrolled' : ''}`}>
          <a className="brand" href="#top" aria-label="Stellar Transport home">
            <img src="/images/stellar-logo-white.png" alt="Stellar Transport" />
          </a>
          <nav className={`nav-links ${menuOpen ? 'nav-links--open' : ''}`} aria-label="Main navigation">
            {navItems.map(item => <button key={item} onClick={() => navigate(item)}>{item}</button>)}
            <button className="nav-quote" onClick={() => openQuote()}>Request a quote <Icon name="arrow" size={18}/></button>
          </nav>
          <button className="menu-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle navigation menu" aria-expanded={menuOpen}>
            <Icon name={menuOpen ? 'close' : 'menu'} />
          </button>
        </header>
      </div>

      <main>
        <section className="hero" id="top">
          <div className="hero-overlay" />
          <div className="hero-grid" />
          <div className="hero-content container">
            <p className="eyebrow"><span /> Specialist road transport across Southern Africa</p>
            <h1>Delivering safety.<br/><em>Driving reliability.</em></h1>
            <p className="hero-copy">Specialist hazardous and non-hazardous road transport backed by trained people, compliant equipment, operational visibility and a safety-first culture.</p>
            <div className="hero-actions">
              <button className="button button--primary" onClick={() => openQuote()}>Request a transport quote <Icon name="arrow" size={19}/></button>
              <button className="button button--ghost" onClick={() => navigate('Services')}>Explore our capabilities</button>
            </div>
            <div className="hero-trust">
              <div><strong>40+</strong><span>years of leadership experience</span></div>
              <div><strong>2000</strong><span>trading since</span></div>
              <div><strong>24/7</strong><span>operational support</span></div>
            </div>
          </div>
          <div className="hero-caption">Stellar Transport fleet • Gauteng, South Africa</div>
        </section>

        <section className="trust-strip" aria-label="Key credentials">
          <div className="container trust-strip__inner">
            <span>SQAS-Africa</span><i />
            <span>CAIA Member</span><i />
            <span>Dangerous Goods Specialists</span><i />
            <span>Live Fleet Visibility</span><i />
            <span>Southern African Capability</span>
          </div>
        </section>

        <section className="section about-section" id="about">
          <div className="container about-grid">
            <div className="about-visual reveal-card">
              <img src="/images/photos/half1/_DSC4850.jpg" alt="Stellar House, the main Stellar Transport building" />
              <div className="experience-card"><strong>25+</strong><span>years operating as Stellar Transport</span></div>
              <div className="image-border" />
            </div>
            <div className="about-copy">
              <p className="section-kicker">Built on experience. Driven by responsibility.</p>
              <h2>A specialist transport partner for demanding products and routes.</h2>
              <p className="lead">Vasa Financing Corporation (Pty) Ltd, trading as Stellar Transport, has operated since 2000 and specialises in the road transportation of hazardous and non-hazardous products.</p>
              <p>Our solutions combine specialist vehicles, trained drivers, preventative maintenance, detailed planning and direct customer communication. The result is dependable transport that protects people, products, operations and the environment.</p>
              <div className="about-pillars">
                <div><Icon name="shield"/><span><strong>Safety-led</strong> processes throughout the journey</span></div>
                <div><Icon name="map"/><span><strong>Regional reach</strong> from strategic Southern African locations</span></div>
                <div><Icon name="clock"/><span><strong>Responsive support</strong> through day and night operations</span></div>
              </div>
              <button className="text-link" onClick={() => navigate('Safety')}>See how we protect every journey <Icon name="arrow" size={18}/></button>
            </div>
          </div>
        </section>

        <section className="section services-section" id="services">
          <div className="container">
            <div className="section-heading section-heading--light">
              <div><p className="section-kicker">Transport solutions</p><h2>Specialised capability.<br/>One accountable partner.</h2></div>
              <p>Every requirement is assessed around the product, loading method, route, compliance needs and delivery environment.</p>
            </div>
            <div className="services-grid">
              {services.map(service => (
                <article className="service-card" key={service.title}>
                  <div className="service-card__top"><span className="service-icon"><Icon name={service.icon} size={34}/></span><span className="service-number">{service.number}</span></div>
                  <h3>{service.title}</h3>
                  <p>{service.text}</p>
                  <button onClick={() => openQuote(service.title)}>Discuss this service <Icon name="arrow" size={17}/></button>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="section safety-section" id="safety">
          <div className="container safety-grid">
            <div className="safety-copy">
              <p className="section-kicker">Safety, quality and compliance</p>
              <h2>Safety is not a claim. It is the system behind every delivery.</h2>
              <p className="lead">Stellar Transport’s management approach links vehicle condition, driver competence, monitoring, communication and continuous improvement.</p>
              <div className="safety-list">
                {safetyPoints.map(point => <div key={point}><span><Icon name="check" size={17}/></span><p>{point}</p></div>)}
              </div>
            </div>
            <div className="safety-visual">
              <img src="/images/photos/half2/_DSC5054 1.jpg" alt="Stellar Transport specialist tanker and truck" />
              <div className="safety-badge"><Icon name="shield" size={34}/><strong>Safety first</strong><span>From dispatch to controlled off-loading</span></div>
              <div className="safety-stat"><span>SQAS-Africa since</span><strong>2003</strong></div>
            </div>
          </div>
        </section>

        <section className="operations-section" id="operations">
          <div className="container">
            <div className="section-heading operations-heading">
              <div><p className="section-kicker">Operational control</p><h2>Visibility and discipline at every stage.</h2></div>
              <p>Technology supports the process, while experienced people remain accountable for each collection, movement and delivery.</p>
            </div>
            <div className="operations-layout">
              <div className="operations-cards">
                {operatingControls.map(item => (
                  <article className="operation-card" key={item.title}>
                    <span><Icon name={item.icon} size={26}/></span>
                    <div><h3>{item.title}</h3><p>{item.text}</p></div>
                  </article>
                ))}
              </div>
              <div className="operations-media">
                <img className="operations-media__primary" src="/images/photos/half2/_DSC4882.jpg" alt="Stellar Transport vehicle undergoing workshop inspection and maintenance" />
                <img className="operations-media__secondary" src="/images/photos/half2/_DSC4940.jpg" alt="Stellar Transport depot and workshop facilities" />
                <div className="operations-media__label"><span>People + process + technology</span><strong>Reliable execution</strong></div>
              </div>
            </div>
          </div>
        </section>

        <section className="coverage-section">
          <div className="coverage-bg" />
          <div className="container coverage-content">
            <div>
              <p className="section-kicker">Regional capability</p>
              <h2>Connecting customers across Southern Africa.</h2>
              <p>Stellar’s operational footprint is supported by locations in Edenvale, Sasolburg and Lobatse, with transport capability across regional routes according to customer requirements.</p>
              <div className="country-tags"><span>South Africa</span><span>Botswana</span><span>SADC routes</span><span>Cross-border planning</span><span>Customer-specific solutions</span></div>
            </div>
            <div className="route-orbit" aria-hidden="true">
              <span className="orbit orbit--one"/><span className="orbit orbit--two"/><span className="orbit orbit--three"/>
              <div className="route-center"><strong>STELLAR</strong><span>Southern Africa</span></div>
              <i className="route-dot route-dot--1"/><i className="route-dot route-dot--2"/><i className="route-dot route-dot--3"/>
            </div>
          </div>
        </section>

        <section className="section fleet-section" id="fleet">
          <div className="container">
            <div className="section-heading">
              <div><p className="section-kicker">Our fleet</p><h2>Built to move safely.<br/>Maintained to perform reliably.</h2></div>
              <p>Real vehicles, real operational capability and a fleet built around specialist transport requirements.</p>
            </div>
            <div className="featured-gallery">
              {highlights.map((image, index) => (
                <button className={`featured-gallery__item featured-gallery__item--${index + 1}`} key={image.src} onClick={() => setActiveImage(image)}>
                  <GalleryImage image={image} eager={index < 6} />
                  <span><small>{image.category}</small>{image.alt}<Icon name="external" size={16}/></span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="people-section">
          <div className="container people-grid">
            <div className="people-image"><img src="/images/photos/half1/12395f41-dc7a-4db8-b502-dd0d897fd83a.jpg" alt="Stellar Transport staff and operations team" /></div>
            <div className="people-copy">
              <p className="section-kicker">The people behind every delivery</p>
              <h2>Experience, accountability and a shared safety culture.</h2>
              <p>Transport performance depends on more than vehicles. Drivers, controllers, technical teams and support staff work together to keep every movement compliant, visible and responsive.</p>
              <div className="people-values"><span>Service excellence</span><span>Trust</span><span>Support</span><span>Reliability</span><span>Purpose</span></div>
            </div>
          </div>
        </section>

        <section className="recruitment-section" id="recruitment">
          <div className="container recruitment-grid">
            <div className="recruitment-copy">
              <p className="section-kicker">Careers at Stellar Transport</p>
              <h2>Build your career with a team that moves safely and reliably.</h2>
              <p className="lead">If you are interested in joining the Stellar Transport team, whether as a Driver, Operations Controller, Workshop Technician, or in any other position, we would love to hear from you.</p>
              <p>Please contact our office on <a href={`tel:${GENERAL_CONTACT.phoneLink}`}>{GENERAL_CONTACT.phoneDisplay}</a> during {RECRUITMENT.hours}, or email your CV and application to <a href={`mailto:${RECRUITMENT.email}`}>{RECRUITMENT.email}</a>.</p>
              <div className="recruitment-actions">
                <a className="button button--primary" href={`mailto:${RECRUITMENT.email}?subject=${encodeURIComponent('Stellar Transport employment application')}`}>Email your CV <Icon name="mail" size={18}/></a>
                <a className="button button--outline" href={`tel:${GENERAL_CONTACT.phoneLink}`}>Call the office <Icon name="phone" size={18}/></a>
              </div>
            </div>
            <div className="recruitment-roles" aria-label="Examples of career opportunities">
              <article><span>01</span><div><h3>Drivers</h3><p>Professional drivers committed to safety, compliance and dependable customer service.</p></div></article>
              <article><span>02</span><div><h3>Operations Controllers</h3><p>Organised coordinators who support planning, communication and delivery visibility.</p></div></article>
              <article><span>03</span><div><h3>Workshop Technicians</h3><p>Skilled technical team members who help maintain fleet reliability and road readiness.</p></div></article>
              <article><span>04</span><div><h3>Other Opportunities</h3><p>Applications for other operational, administrative and support positions are welcome.</p></div></article>
            </div>
          </div>
        </section>

        <section className="recognition-section">
          <div className="container recognition-grid">
            <div>
              <p className="section-kicker">Recognition and trust</p>
              <h2>Industry experience recognised through service.</h2>
            </div>
            <div className="award"><span>2013</span><p>AEL Mining Services<br/><strong>Hauler of the Year</strong></p></div>
            <div className="award"><span>2015</span><p>CAIA Responsible Care<br/><strong>Hauler of the Year</strong></p></div>
            <div className="award"><span>2017</span><p>Sasol recognition for<br/><strong>Outstanding Service &amp; Support</strong></p></div>
          </div>
        </section>

        <section className="section full-gallery-section" id="gallery">
          <div className="container">
            <div className="section-heading gallery-heading">
              <div><p className="section-kicker">Stellar in action</p><h2>Fleet, people, operations and facilities.</h2></div>
              <p>Stellar Transport’s fleet, facilities, operations and people — presented in a carefully organised gallery for fast, high-quality browsing on desktop and mobile.</p>
            </div>
            <div className="gallery-filters" role="group" aria-label="Filter gallery">
              {categories.map(category => <button className={galleryCategory === category ? 'active' : ''} key={category} onClick={() => changeCategory(category)}>{category}</button>)}
            </div>
            <div className="gallery-masonry">
              {filteredGallery.map((image, index) => (
                <button className="gallery-card" key={image.src} onClick={() => setActiveImage(image)}>
                  <GalleryImage image={image} eager={index < 3} />
                  <span><small>{image.category}</small>{image.alt}<Icon name="external" size={16}/></span>
                </button>
              ))}
            </div>
            {(() => {
              const total = galleryCategory === 'All' ? gallery.length : gallery.filter(item => item.category === galleryCategory).length;
              if (total <= 12) return null;
              const allVisible = galleryLimit >= total;
              return (
                <div className="gallery-more">
                  <button className="button button--outline" onClick={() => setGalleryLimit(allVisible ? 12 : Math.min(galleryLimit + 12, total))}>
                    {allVisible ? 'Show fewer images' : `Load more photos (${Math.min(galleryLimit, total)} of ${total})`} <Icon name="arrow" size={18}/>
                  </button>
                </div>
              );
            })()}
          </div>
        </section>

        <section className="quote-banner" id="contact">
          <div className="container quote-banner__inner">
            <div>
              <p className="section-kicker">Start the conversation</p>
              <h2>Tell us what needs to move.<br/>We’ll help plan the right solution.</h2>
            </div>
            <button className="button button--white" onClick={() => openQuote()}>Request a quote <Icon name="arrow" size={19}/></button>
          </div>
          <div className="container contact-row">
            <a href={`tel:${GENERAL_CONTACT.phoneLink}`}><Icon name="phone"/><span><small>Office telephone</small>{GENERAL_CONTACT.phoneDisplay}</span></a>
            <a href={`mailto:${CONTACT.email}`}><Icon name="mail"/><span><small>Quotation enquiries — Sangi</small>{CONTACT.email}</span></a>
            <a href={`mailto:${VALERIO_CONTACT.email}`}><Icon name="mail"/><span><small>Quotation enquiries — Valerio</small>{VALERIO_CONTACT.email}</span></a>
            <a href={`mailto:${RECRUITMENT.email}`}><Icon name="clipboard"/><span><small>Careers and applications</small>{RECRUITMENT.email}</span></a>
          </div>
        </section>
      </main>

      <footer>
        <div className="container footer-grid">
          <div className="footer-brand"><img src="/images/stellar-logo-white.png" alt="Stellar Transport"/><p>Specialist transportation of hazardous and non-hazardous products across Southern Africa.</p></div>
          <div><h4>Company</h4><button onClick={() => navigate('About')}>About</button><button onClick={() => navigate('Safety')}>Safety &amp; quality</button><button onClick={() => navigate('Fleet')}>Fleet</button><button onClick={() => navigate('Recruitment')}>Recruitment</button><button onClick={() => navigate('Gallery')}>Gallery</button><a href="/privacy.html" target="_blank" rel="noreferrer">Privacy notice</a></div>
          <div><h4>Locations</h4><span className="footer-location"><strong>Head Office</strong><br/>19 Fountain Rd, Eastleigh, Edenvale, Johannesburg, South Africa</span><span className="footer-location"><strong>Satellite Depot</strong><br/>57 Venus Street, Naledi, Sasolburg, South Africa</span><span className="footer-location"><strong>Botswana</strong><br/>Plot 3049, Industrial Site, Lobatse, Botswana</span></div>
          <div><h4>Contact</h4><a href={`tel:${GENERAL_CONTACT.phoneLink}`}>Office: {GENERAL_CONTACT.phoneDisplay}</a><a href={`mailto:${CONTACT.email}`}>Sangi: {CONTACT.email}</a><a href={`mailto:${VALERIO_CONTACT.email}`}>Valerio: {VALERIO_CONTACT.email}</a><a href={`mailto:${RECRUITMENT.email}`}>Recruitment: {RECRUITMENT.email}</a><button onClick={() => openQuote()}>Request a quote</button></div>
        </div>
        <div className="container footer-bottom"><span>© {new Date().getFullYear()} Vasa Financing Corporation (Pty) Ltd trading as Stellar Transport. All rights reserved.</span><span>Member of the Chemical &amp; Allied Industries Association (CAIA).</span></div>
      </footer>

      <a className="floating-call" href={`tel:${GENERAL_CONTACT.phoneLink}`} aria-label={`Call Stellar Transport on ${GENERAL_CONTACT.phoneDisplay}`} title={`Call ${GENERAL_CONTACT.phoneDisplay}`}><Icon name="phone" size={26}/></a>

      {quoteOpen && <QuoteModal onClose={closeQuote} contact={CONTACT} selectedService={selectedService} />}
      {activeImage && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label="Fleet image preview" onClick={() => setActiveImage(null)}>
          <button onClick={() => setActiveImage(null)} aria-label="Close image"><Icon name="close"/></button>
          <figure onClick={event => event.stopPropagation()}><img src={activeImage.src} alt={activeImage.alt}/><figcaption><span>{activeImage.category}</span>{activeImage.alt}</figcaption></figure>
        </div>
      )}
    </div>
  );
}

function QuoteModal({ onClose, contact, selectedService = '' }) {
  const initial = {
    name: '', company: '', email: '', phone: '', cargo: '', quantity: '', hazardous: '', pickup: '', destination: '', collectionDate: '', deliveryDate: '', service: selectedService, frequency: '', details: '', consent: false, website: '', turnstileToken: ''
  };
  const [form, setForm] = useState(initial);
  const [securityConfig, setSecurityConfig] = useState({ loading: true, enabled: false, required: false, siteKey: '', testMode: false });
  const [turnstileError, setTurnstileError] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [status, setStatus] = useState({ state: 'idle', message: '', reference: '', callUrl: '', emailUrl: '', pdfUrl: '', pdfGenerated: false, emailSent: false, pdfEmailAttached: false, smsSent: false, pdfSmsLinkSent: false, pdfSmsMediaSent: false, smsMode: '', smsRecipientCount: 0, smsDeliveredCount: 0, emailRecipientCount: 0, emailDeliveredCount: 0, emailConfigured: false, emailVerified: false, smsConfigured: false });

  useEffect(() => {
    let cancelled = false;
    fetch('/api/config', { headers: { Accept: 'application/json' } })
      .then(response => response.ok ? response.json() : Promise.reject(new Error('Security configuration could not be loaded.')))
      .then(data => {
        if (cancelled) return;
        setSecurityConfig({
          loading: false,
          enabled: Boolean(data.turnstile?.enabled),
          required: Boolean(data.turnstile?.required),
          siteKey: data.turnstile?.siteKey || '',
          testMode: Boolean(data.turnstile?.testMode)
        });
      })
      .catch(error => {
        if (cancelled) return;
        setSecurityConfig({ loading: false, enabled: false, required: true, siteKey: '', testMode: false });
        setTurnstileError(error.message);
      });
    return () => { cancelled = true; };
  }, []);

  const update = event => {
    const { name, value, type, checked } = event.target;
    setForm(current => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
  };

  const setTurnstileToken = useCallback(token => {
    setTurnstileError('');
    setForm(current => ({ ...current, turnstileToken: token }));
  }, []);

  const resetTurnstile = () => {
    setForm(current => ({ ...current, turnstileToken: '' }));
    setTurnstileResetKey(current => current + 1);
  };

  const submit = async event => {
    event.preventDefault();
    if (securityConfig.loading) {
      setStatus({ state: 'error', message: 'Please wait for the security check to load.', callUrl: `tel:${contact.phoneLink}`, emailUrl: `mailto:${contact.email}` });
      return;
    }
    if (securityConfig.required && !form.turnstileToken) {
      setTurnstileError('Please complete the human verification before submitting.');
      return;
    }

    setStatus({ state: 'loading', message: 'Sending your enquiry…' });
    try {
      const response = await fetch('/api/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(form)
      });
      const data = await response.json();
      if (!response.ok) {
        if (data.code === 'TURNSTILE_FAILED') resetTurnstile();
        throw new Error(data.message || 'Unable to send the request.');
      }
      setStatus({ state: 'success', message: data.message, reference: data.reference, callUrl: data.callUrl, emailUrl: data.emailUrl, pdfUrl: data.pdfUrl || '', pdfGenerated: Boolean(data.pdfGenerated), emailSent: Boolean(data.emailSent), pdfEmailAttached: Boolean(data.pdfEmailAttached), smsSent: Boolean(data.smsSent), pdfSmsLinkSent: Boolean(data.pdfSmsLinkSent), pdfSmsMediaSent: Boolean(data.pdfSmsMediaSent), smsMode: data.smsMode || '', smsRecipientCount: Number(data.smsRecipientCount || 0), smsDeliveredCount: Number(data.smsDeliveredCount || 0), emailRecipientCount: Number(data.emailRecipientCount || 0), emailDeliveredCount: Number(data.emailDeliveredCount || 0), emailConfigured: Boolean(data.emailConfigured), emailVerified: Boolean(data.emailVerified), smsConfigured: Boolean(data.smsConfigured) });
    } catch (error) {
      const body = encodeURIComponent(`Hello, I would like a Stellar Transport quotation.\n\nName: ${form.name}\nCompany: ${form.company}\nPhone: ${form.phone}\nCargo: ${form.cargo}\nQuantity: ${form.quantity}\nFrom: ${form.pickup}\nTo: ${form.destination}\nDetails: ${form.details}`);
      setStatus({
        state: 'error',
        message: `${error.message} You can still contact the Stellar office directly by telephone or email.`,
        callUrl: `tel:${contact.phoneLink}`,
        emailUrl: `mailto:${contact.email}?subject=${encodeURIComponent('Stellar Transport quote request')}&body=${body}`
      });
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="quote-title" onMouseDown={event => event.target === event.currentTarget && onClose()}>
      <div className="quote-modal">
        <button className="modal-close" onClick={onClose} aria-label="Close quote form"><Icon name="close"/></button>
        {status.state === 'success' ? (
          <div className="quote-success">
            <span className="success-icon"><Icon name="check" size={34}/></span>
            <p className="section-kicker">Request received</p>
            <h2>Thank you, {form.name.split(' ')[0]}.</h2>
            <p>{status.message}</p>
            <div className="reference">Quote reference <strong>{status.reference}</strong></div>
            <div className="notification-status">
              <span className={status.pdfGenerated ? 'sent' : 'pending'}>PDF: {status.pdfGenerated ? 'generated successfully' : 'not generated'}</span>
              <span className={status.emailSent && status.pdfEmailAttached ? 'sent' : 'pending'}>Email: {status.emailSent && status.pdfEmailAttached ? `sent with PDF attached${status.emailRecipientCount ? ` (${status.emailDeliveredCount}/${status.emailRecipientCount})` : ''}` : status.emailConfigured ? 'delivery failed - please contact the office' : 'delivery pending'}</span>
              {(status.smsConfigured || status.smsSent) && <span className={status.smsSent ? 'sent' : 'pending'}>SMS: {status.smsSent ? `${status.pdfSmsMediaSent ? 'PDF sent as media' : status.pdfSmsLinkSent ? 'secure PDF link sent' : 'alert sent'}${status.smsRecipientCount ? ` (${status.smsDeliveredCount}/${status.smsRecipientCount})` : ''}` : 'delivery failed - please contact the office'}</span>}
            </div>
            <div className="success-actions">
              {status.pdfUrl && <a className="button button--primary" href={status.pdfUrl} target="_blank" rel="noreferrer">Open PDF record</a>}
              <a className={status.pdfUrl ? 'button button--outline' : 'button button--primary'} href={status.callUrl}>Call the office</a>
              <a className="button button--outline" href={status.emailUrl}>Open in email</a>
            </div>
            <button className="text-link" onClick={onClose}>Close</button>
          </div>
        ) : (
          <>
            <div className="modal-heading"><p className="section-kicker">Transport quotation</p><h2 id="quote-title">Tell us about your load.</h2><p>Provide the important details below so the transport requirement can be assessed accurately.</p></div>
            <form onSubmit={submit}>
              <div className="honeypot" aria-hidden="true"><label>Website<input name="website" value={form.website} onChange={update} tabIndex="-1" autoComplete="off"/></label></div>
              <div className="form-grid">
                <label>Full name *<input name="name" value={form.name} onChange={update} required maxLength="120" autoComplete="name" placeholder="Your full name"/></label>
                <label>Company<input name="company" value={form.company} onChange={update} maxLength="160" autoComplete="organization" placeholder="Company name"/></label>
                <label>Email address *<input type="email" name="email" value={form.email} onChange={update} required maxLength="180" autoComplete="email" placeholder="name@company.co.za"/></label>
                <label>Phone number *<input type="tel" name="phone" value={form.phone} onChange={update} required maxLength="50" autoComplete="tel" placeholder="+27 ..."/></label>
                <label className="form-wide">Product / cargo *<input name="cargo" value={form.cargo} onChange={update} required maxLength="300" placeholder="What needs to be transported?"/></label>
                <label>Approximate quantity<input name="quantity" value={form.quantity} onChange={update} maxLength="100" placeholder="Tonnes, litres or units"/></label>
                <label>Hazardous cargo? *<select name="hazardous" value={form.hazardous} onChange={update} required><option value="">Select</option><option>Yes</option><option>No</option><option>Not sure</option></select></label>
                <label>Preferred service<select name="service" value={form.service} onChange={update}><option value="">Select</option>{services.map(service => <option key={service.title} value={service.title}>{service.title}</option>)}<option value="Not sure">Not sure</option></select></label>
                <label>Frequency<select name="frequency" value={form.frequency} onChange={update}><option value="">Select</option><option>Once-off</option><option>Daily</option><option>Weekly</option><option>Monthly</option><option>Ongoing contract</option><option>Not sure</option></select></label>
                <label>Collection point *<input name="pickup" value={form.pickup} onChange={update} required maxLength="240" placeholder="Town / site / province"/></label>
                <label>Delivery point *<input name="destination" value={form.destination} onChange={update} required maxLength="240" placeholder="Town / site / country"/></label>
                <label>Collection date<input type="date" name="collectionDate" value={form.collectionDate} onChange={update}/></label>
                <label>Required delivery date<input type="date" name="deliveryDate" min={form.collectionDate || undefined} value={form.deliveryDate} onChange={update}/></label>
                <label className="form-wide">Additional details<textarea name="details" value={form.details} onChange={update} maxLength="2500" rows="4" placeholder="Packaging, loading or off-loading requirements, site restrictions, product documentation or anything else we should know."/></label>
                <label className="form-wide consent-field"><input type="checkbox" name="consent" checked={form.consent} onChange={update} required/><span>I agree that Stellar Transport may use these details to respond to this quotation enquiry. Read the <a href="/privacy.html" target="_blank" rel="noreferrer">privacy notice</a>. *</span></label>
                <div className="form-wide human-check">
                  <div className="human-check__heading"><strong>Security check</strong><span>Helps prevent automated spam and protects the quotation inbox.</span></div>
                  {securityConfig.loading && <p className="human-check__loading">Loading human verification…</p>}
                  {!securityConfig.loading && securityConfig.enabled && (
                    <TurnstileWidget siteKey={securityConfig.siteKey} onToken={setTurnstileToken} onError={setTurnstileError} resetKey={turnstileResetKey}/>
                  )}
                  {!securityConfig.loading && !securityConfig.enabled && !securityConfig.required && <p className="human-check__loading">Human verification is disabled for this environment.</p>}
                  {securityConfig.testMode && <p className="human-check__test">Presentation test mode is active. Replace the Turnstile test keys before the permanent launch.</p>}
                  {turnstileError && <p className="human-check__error" role="alert">{turnstileError}</p>}
                </div>
              </div>
              {status.state === 'error' && <div className="form-error"><p>{status.message}</p><a href={status.callUrl}>Call office</a><a href={status.emailUrl}>Email</a></div>}
              <div className="form-footer"><p>The website generates a formal PDF, emails it to the authorised quotation team, and retains the request only for the configured business period. Secure PDF links expire automatically.</p><button className="button button--primary" disabled={status.state === 'loading' || securityConfig.loading || (securityConfig.required && !form.turnstileToken)}>{status.state === 'loading' ? 'Sending…' : 'Submit quote request'} <Icon name="arrow" size={18}/></button></div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

export default App;