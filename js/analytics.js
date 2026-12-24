// Google Analytics 4. The build adds this file only when analytics.ga4_measurement_id is set in content/content.yaml.
// Events carry no form data: whatsapp_click here, generate_lead from js/workshops.js after a confirmed registration.
(() => {
  const id = document.currentScript?.dataset.ga4Id;
  if (!id) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', id);

  document.addEventListener('click', event => {
    if (event.target.closest?.('a[href^="https://wa.me/"]')) window.gtag('event', 'whatsapp_click');
  });
})();
