// The ready-made group behind "Try a sample assignment". Tasks are pre-written (no AI call),
// and a few are already claimed or finished so the board, Fair split and receipt have something to show.

export const SAMPLE_GROUP = {
  title: 'Marketing Strategy Report & Pitch',
  course: 'BUS2003',
  dueInDays: 21,
  summary: 'A 3,000-word marketing strategy for a real local business, a 10-minute pitch, and individual peer evaluations.',
  brief: `BUS2003 Marketing Strategy — Group Assignment 2 (30%)

Task: In groups of 4, develop a marketing strategy for a real local small business of your choice (e.g. a café, bike shop or tuition centre). You must interview the business owner for at least 20 minutes.

Deliverables
1. Written report (3,000 words ± 10%, excluding references and appendices), including:
   • Executive summary (max 250 words)
   • Situation analysis using PESTLE and SWOT
   • Competitor analysis of at least three direct competitors
   • Findings from a primary customer survey (minimum 30 respondents) with at least two charts
   • Segmentation, targeting and positioning (STP)
   • Recommended 7Ps marketing mix
   • 6-month implementation timeline and budget (max $5,000)
2. 10-minute group presentation in Week 12 — every member must speak.
3. Peer evaluation form — submitted individually after the presentation.

Formatting: APA 7th referencing with at least 12 credible sources (6 must be academic journal articles). Submit one PDF per group via the LMS by 11:59 pm Friday of Week 11. Late submissions lose 10% per day.

Marking: Analysis 30% · Recommendations 25% · Research & evidence 20% · Presentation 15% · Writing & referencing 10%`,
  // The first member starts the group; the last one is the person trying the sample.
  members: ['Aisha', 'Ben', 'Chen', 'Dev'],
  you: 'Dev',
  tasks: [
    { title: 'Pick the business and book the owner interview', phase: 'Planning', points: 2,
      description: 'Shortlist two local businesses, get the owner to agree to a 20-minute interview, and share the time with the group.',
      by: 'Aisha', done: true, note: 'Kopi Lane café said yes. Interview with the owner is booked for Tuesday at 3 pm.' },
    { title: 'Interview the owner and write up notes', phase: 'Research', points: 3,
      description: 'Run the 20+ minute interview, record it with permission, and turn it into a page of key quotes and facts.',
      by: 'Aisha' },
    { title: 'Run the customer survey', phase: 'Data', points: 5,
      description: 'Write 10–12 questions, get at least 30 responses from real customers, and export the results.',
      by: 'Ben' },
    { title: 'Competitor analysis of three rivals', phase: 'Research', points: 3,
      description: 'Compare three direct competitors on price, product, location and online presence in one table.',
      by: 'Chen', done: true, note: 'Compared Kopi Lane with three cafés within 1 km. The table is in section 3 of the shared doc.' },
    { title: 'PESTLE and SWOT situation analysis', phase: 'Writing', points: 5,
      description: 'Write the situation analysis, about 700 words, using the interview notes and competitor table.' },
    { title: 'Survey charts and findings', phase: 'Data', points: 3,
      description: 'Make at least two clear charts from the survey and write what they show in about 300 words.' },
    { title: 'STP and 7Ps marketing mix', phase: 'Writing', points: 5,
      description: 'Choose the target segment and positioning, then recommend the 7Ps. This section carries the most marks.' },
    { title: '6-month timeline and $5,000 budget', phase: 'Planning', points: 3,
      description: 'Lay out month-by-month actions with costs, staying under $5,000 in total.' },
    { title: 'Executive summary and APA references', phase: 'Editing', points: 2,
      description: 'Write the summary (max 250 words) last, and check there are 12+ sources with 6 journal articles in APA 7th.' },
    { title: 'Pitch slides and speaking order', phase: 'Presentation', points: 5,
      description: 'Build 10 minutes of slides and give every member a part to speak, then run one timed rehearsal.' },
    { title: 'Proofread and submit the PDF', phase: 'Admin', points: 1,
      description: 'Check the word count, export one PDF and submit it on the LMS before 11:59 pm Friday of Week 11.' },
  ] as { title: string; phase: string; points: number; description: string; by?: string; done?: boolean; note?: string }[],
};
