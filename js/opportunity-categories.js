(function (root, createConfig) {
  const config = createConfig();
  if (typeof module !== 'undefined' && module.exports) module.exports = config;
  if (root) root.YOPOpportunityCategories = config;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const categories = [
    { value: 'job', label: 'Job', icon: 'job' },
    { value: 'internship', label: 'Internship', icon: 'internship' },
    { value: 'learnership', label: 'Learnership', icon: 'learnership' },
    { value: 'bursary', label: 'Bursary', icon: 'bursary' },
    { value: 'apprenticeship', label: 'Apprenticeship', icon: 'learnership' },
    { value: 'course', label: 'Course', icon: 'course' },
    { value: 'free-course', label: 'Free course', icon: 'course' },
    { value: 'skills-programme', label: 'Skills programme', icon: 'skills' },
    { value: 'career-event', label: 'Career event', icon: 'event' }
  ];
  const aliases = new Map([
    ['jobs', 'job'],
    ['internships', 'internship'],
    ['learnerships', 'learnership'],
    ['bursaries', 'bursary'],
    ['apprenticeships', 'apprenticeship'],
    ['courses', 'course'],
    ['free-courses', 'free-course'],
    ['skills-program', 'skills-programme'],
    ['skills-programs', 'skills-programme'],
    ['skills-programmes', 'skills-programme'],
    ['career-events', 'career-event']
  ]);
  const listingTypes = [
    { value: 'specific_opportunity', label: 'Specific opportunity' },
    { value: 'ongoing_programme', label: 'Ongoing programme' },
    { value: 'opportunity_platform', label: 'Opportunity platform' }
  ];
  const values = new Set(categories.map((category) => category.value));

  function normalize(value) {
    const slug = String(value || '').trim().toLowerCase().replace(/[\s_]+/g, '-').replace(/-+/g, '-');
    const canonical = aliases.get(slug) || slug;
    return values.has(canonical) ? canonical : null;
  }

  function label(value) {
    const canonical = normalize(value);
    return categories.find((category) => category.value === canonical)?.label || 'Needs category review';
  }

  function listingTypeLabel(value) {
    return listingTypes.find((listingType) => listingType.value === value)?.label || 'Missing listing type';
  }

  return Object.freeze({ categories: Object.freeze(categories), listingTypes: Object.freeze(listingTypes), normalize, label, listingTypeLabel });
}));