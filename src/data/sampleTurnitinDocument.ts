import type { TurnitinMatchedSource, TurnitinReportState } from '../types/turnitin';
import { createInitialReportState } from './sampleDocument';
import { blocksToDocPages } from '../utils/docPageEditor';
import {
  clearTurnitinHighlightsInHtml,
  scaleTurnitinHighlightsToPercent,
} from '../utils/turnitinEngine';

export function createInitialTurnitinState(): TurnitinReportState {
  const baseSample = createInitialReportState();
  const cleanPages = blocksToDocPages(baseSample.blocks).map((p) => ({
    ...p,
    html: clearTurnitinHighlightsInHtml(p.html),
  }));

  const initialSources: TurnitinMatchedSource[] = [
    {
      id: 'trn-src-1',
      rank: 1,
      category: 'Internet',
      name: 'pphouse.org',
      similarityPercent: 8,
      sourceUrl: 'https://pphouse.org',
      matchedExcerpt:
        'adaptive root-zone scheduling significantly reduces cumulative groundwater extraction without compromising vegetative biomass yield',
    },
    {
      id: 'trn-src-2',
      rank: 2,
      category: 'Internet',
      name: 'www.paneco.ru',
      similarityPercent: 0.5,
      sourceUrl: 'https://www.paneco.ru',
      matchedExcerpt:
        'automated drip control frameworks demonstrated measurable gains in agronomic productivity when sensor thresholds are dynamically calibrated',
    },
    {
      id: 'trn-src-3',
      rank: 3,
      category: 'Internet',
      name: 'www.bhumipublishing.com',
      similarityPercent: 0.5,
      sourceUrl: 'https://www.bhumipublishing.com',
      matchedExcerpt:
        'whenever 24-hour forecast evapotranspiration exceeded 6.2 mm/day, preventing stomatal stress',
    },
    {
      id: 'trn-src-4',
      rank: 4,
      category: 'Publication',
      name: 'Antony, Verdine Virginia. "Evaluation of the Efficacy of Azadirachta Indica (NEEM) …',
      similarityPercent: 0.5,
      sourceUrl: 'https://scholar.google.com',
      matchedExcerpt:
        'integrate multispectral drone canopy indices and automated fertigation dosing',
    },
    {
      id: 'trn-src-5',
      rank: 5,
      category: 'Internet',
      name: 'www.unanijournal.com',
      similarityPercent: 0.5,
      sourceUrl: 'https://www.unanijournal.com',
    },
    {
      id: 'trn-src-6',
      rank: 6,
      category: 'Publication',
      name: 'Anthony J. Hannan. "Gene-environment interactions modulating brain disorders: …',
      similarityPercent: 0.5,
      sourceUrl: 'https://scholar.google.com',
    },
    {
      id: 'trn-src-7',
      rank: 7,
      category: 'Internet',
      name: 'mvrkrao.blogspot.com',
      similarityPercent: 0.5,
      sourceUrl: 'https://mvrkrao.blogspot.com',
    },
    {
      id: 'trn-src-8',
      rank: 8,
      category: 'Internet',
      name: 'ir.knust.edu.gh',
      similarityPercent: 0.5,
      sourceUrl: 'https://ir.knust.edu.gh',
    },
    {
      id: 'trn-src-9',
      rank: 9,
      category: 'Submitted works',
      name: 'Oral Roberts University on 2016-03-30',
      similarityPercent: 0.5,
    },
  ];

  const overallPct = 12;
  const scaled = scaleTurnitinHighlightsToPercent(cleanPages, overallPct, initialSources);

  return {
    metadata: {
      documentTitle: 'Rewive Paper.docx',
      folderName: 'My Files',
      assignmentName: 'My Files',
      institutionName: 'Indian Institute of Management Calcutta',
      submissionId: 'trn:oid:::30493:93248577',
      submissionDate: 'Apr 28, 2025, 10:30 AM GMT+5:30',
      downloadDate: 'Apr 28, 2025, 10:32 AM GMT+5:30',
      fileName: 'Rewive Paper.docx',
      fileSize: '114.1 KB',
      totalPages: 9,
      totalWords: 2412,
      totalCharacters: 14117,
    },
    filters: {
      excludeBibliography: true,
      excludeQuotedText: true,
      excludeCitedText: true,
      excludeSmallMatches: false,
      smallMatchesWords: 10,
    },
    matchGroups: {
      notCitedOrQuotedCount: 27,
      notCitedOrQuotedPercent: overallPct,
      missingQuotationsCount: 0,
      missingQuotationsPercent: 0,
      missingCitationCount: 0,
      missingCitationPercent: 0,
      citedAndQuotedCount: 0,
      citedAndQuotedPercent: 0,
    },
    breakdown: {
      overallSimilarityPercent: overallPct,
      internetPercent: 11,
      publicationsPercent: 2,
      submittedWorksPercent: 3,
    },
    integrityFlags: {
      flagCount: 0,
      summaryText: 'No suspicious text manipulations found.',
    },
    sources: initialSources,
    syncSourcesToOverall: false,
    blocks: baseSample.blocks,
    docPages: scaled.pages,
  };
}
