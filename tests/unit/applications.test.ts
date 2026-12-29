import { describe, expect, it } from 'vitest';
import { parseCsv } from '../../src/main/services/csv.ts';
import type { ApplicationInput } from '../../src/shared/types.ts';
import { setup } from './helpers.ts';

const NAUKRI = 1, LINKEDIN = 2;
const app = (extra: Partial<ApplicationInput> = {}): ApplicationInput => ({
  platformId: NAUKRI, company: 'Acme', role: 'AI Engineer', status: 'applied', appliedOn: null, location: '', link: '', contact: '', nextStep: '', nextStepOn: null, notes: '', ...extra,
});

describe('csv', () => {
  it('keeps quotes, commas and line breaks inside cells', () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, ""y""","line 1\nline 2"\r\n\r\nlast,1')).toEqual([
      { line: 1, cells: ['a', 'b'] }, { line: 2, cells: ['x, "y"', 'line 1\nline 2'] }, { line: 5, cells: ['last', '1'] },
    ]);
  });
  it('recognises semicolons and tabs', () => {
    expect(parseCsv('a;b\n1;2')[1]!.cells).toEqual(['1', '2']);
    expect(parseCsv('a\tb\n1\t2')[1]!.cells).toEqual(['1', '2']);
  });
});

describe('sites', () => {
  it('recognises a site from a link, and only from its real address', () => {
    const { applications: a } = setup();
    expect(a.detectPlatform('https://www.naukri.com/job-listings-ai-engineer')).toBe(NAUKRI);
    expect(a.detectPlatform('https://in.linkedin.com/jobs/view/123')).toBe(LINKEDIN);
    for (const bad of ['https://notnaukri.com/x', 'https://naukri.com.evil.example/x', 'naukri', 'javascript:alert(1)']) expect(a.detectPlatform(bad)).toBeNull();
  });

  it('builds the same search for each site', () => {
    const { applications: a } = setup();
    const ids = a.platforms().map((p) => p.id);
    const links = Object.fromEntries(a.searchLinks('AI Engineer', 'New Delhi', ids).map((l) => [l.name, l.url]));
    expect(links['Naukri']).toBe('https://www.naukri.com/ai-engineer-jobs-in-new-delhi');
    expect(links['LinkedIn']).toBe('https://www.linkedin.com/jobs/search/?keywords=AI%20Engineer&location=New%20Delhi');
    expect(links['Wellfound']).toBe('https://wellfound.com/jobs');
    expect(links['Company site']).toBeUndefined();
    expect(a.searchLinks('AI Engineer', '', [NAUKRI])[0]!.url).toBe('https://www.naukri.com/ai-engineer-jobs');
    expect(() => a.savePlatform({ name: 'Bad', home: 'file:///c:/x', search: '' })).toThrow(/https/);
  });

  it('adds sites, and keeps one that still has applications', () => {
    const { applications: a } = setup();
    a.savePlatform({ name: 'WorkIndia', home: 'https://www.workindia.in/', search: '' });
    expect(a.detectPlatform('https://www.workindia.in/jobs/1')).toBe(8);
    expect(() => a.savePlatform({ name: 'workindia', home: '', search: '' })).toThrow(/already/);
    a.save(app({ platformId: 8 }));
    expect(() => a.removePlatform(8)).toThrow(/1 application\./);
    expect(a.platforms().find((p) => p.id === 8)!.count).toBe(1);
  });
});

describe('applications', () => {
  it('counts a sent application once, on the day it was sent', () => {
    const s = setup();
    const id = s.applications.save(app({ status: 'saved' }));
    expect(s.activity.days('2026-01-01', '2026-12-31')).toEqual([]);
    s.applications.save(app({ id, status: 'applied', appliedOn: '2026-12-20' }));
    s.applications.save(app({ id, status: 'interview', appliedOn: '2026-12-20' }));
    expect(s.activity.days('2026-01-01', '2026-12-31')).toEqual([{ day: '2026-12-20', points: 1 }]);
  });

  it('counts a new application even after the latest one was deleted', () => {
    const s = setup();
    s.applications.remove(s.applications.save(app()));
    s.goTo('2026-12-30');
    s.applications.save(app({ company: 'Beta' }));
    expect(s.activity.day('2026-12-30').map((e) => e.kind)).toEqual(['application-sent']);
  });

  it('refuses an empty company and a link that is not a web address', () => {
    const { applications: a } = setup();
    expect(() => a.save(app({ company: '  ' }))).toThrow(/company/);
    expect(() => a.save(app({ link: 'javascript:alert(1)' }))).toThrow(/web address/);
    expect(() => a.save(app({ id: 99 }))).toThrow(/no longer/);
  });

  it('shows due steps, and suggests a follow-up after 10 quiet days', () => {
    const s = setup();
    s.applications.save(app({ company: 'Due', nextStep: 'Send assessment', nextStepOn: '2026-12-30' }));
    s.applications.save(app({ company: 'Quiet' }));
    s.applications.save(app({ company: 'Closed', status: 'rejected' }));
    s.applications.save(app({ company: 'Old', appliedOn: '2026-10-01' }));
    expect(s.applications.dueSteps('2026-12-29')).toEqual([]);
    expect(s.applications.dueSteps('2026-12-31')).toMatchObject([{ company: 'Due', overdue: true }]);
    expect(s.applications.dueSteps('2027-01-08').map((x) => x.company)).toEqual(['Due', 'Quiet']);
  });
});

describe('import and export', () => {
  const linkedIn = `Application Date,Contact Email,Contact Phone Number,Company Name,Job Title,Job Url,Resume Name,Question And Answers
"12/5/26, 9:14 PM",me@example.com,123,"Acme, Inc.",AI Engineer,https://www.linkedin.com/jobs/view/1,cv.pdf,"Years? 3
Notice: ""none"""
"12/20/26, 9:14 AM",,,Beta,ML Engineer,https://www.linkedin.com/jobs/view/2,cv.pdf,
,,,,No company,https://www.linkedin.com/jobs/view/3,,
`;

  it('reads a LinkedIn export, and adds nothing the second time', () => {
    const s = setup();
    expect(s.applications.importCsv(linkedIn, NAUKRI)).toEqual({ added: 2, skipped: 0, failed: [{ line: 5, reason: 'No company name' }] });
    expect(s.applications.list()).toMatchObject([
      { company: 'Beta', appliedOn: '2026-12-20', platformId: LINKEDIN }, { company: 'Acme, Inc.', appliedOn: '2026-12-05', status: 'applied', platformId: LINKEDIN },
    ]);
    expect(s.applications.importCsv(linkedIn, NAUKRI)).toMatchObject({ added: 0, skipped: 2 });
  });

  it('reads day-first dates in other files and rejects impossible ones', () => {
    const s = setup();
    const result = s.applications.importCsv('Company,Role,Applied on\nA,X,03/04/2026\nB,X,28 Dec 2026\nC,X,45/45/2026', NAUKRI);
    expect(result).toMatchObject({ added: 2, failed: [{ line: 4, reason: 'Date not understood: 45/45/2026' }] });
    expect(Object.fromEntries(s.applications.list().map((a) => [a.company, a.appliedOn]))).toEqual({ A: '2026-04-03', B: '2026-12-28' });
    expect(() => s.applications.importCsv('Foo,Bar\n1,2', NAUKRI)).toThrow(/Company/);
  });

  it('gets every field back from its own export', () => {
    const from = setup();
    const full = app({ company: '=SUM(A1)', role: 'Lead, "AI"', status: 'interview', appliedOn: '2026-11-02', location: 'पुणे', link: 'https://jobs.example.com/?id=1', contact: '+91 98765', nextStep: '-prepare', nextStepOn: '2027-01-02', notes: 'one\ntwo; three' });
    from.applications.save(full);
    const csv = from.applications.exportCsv();
    expect(csv).toContain("'=SUM(A1)");
    const to = setup();
    expect(to.applications.importCsv(csv, LINKEDIN)).toMatchObject({ added: 1, failed: [] });
    expect(to.applications.list()[0]).toMatchObject(full);
  });

  it('keeps two jobs at one company apart when their links differ', () => {
    const s = setup();
    const csv = 'Company,Role,Link\nA,X,https://a.example.com/1\nA,X,https://a.example.com/2\nA,X,https://a.example.com/2/';
    expect(s.applications.importCsv(csv, NAUKRI)).toMatchObject({ added: 2, skipped: 1 });
  });
});
