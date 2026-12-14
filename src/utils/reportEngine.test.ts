import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  generateSubmissionId,
  formatTimestamp,
  getGradeInfo,
  getOverallSimilarity,
  computePieGeometry,
  computeDonutGeometry,
  computeChartCalloutGeometry,
  syncSourcesToChartPercentages,
  calculateWordCount,
  paginateBlocks,
} from './reportMath';
import {
  applyHighlightRange,
  updateSegmentById,
  removeHighlightById,
  autoHighlightBlocks,
} from './highlightEngine';
import { parseDocxArrayBuffer } from './docxParser';
import type { DocBlock, MatchedSource, TextSegment } from '../types/report';

test('generateSubmissionId always returns a 7-digit numeric string', () => {
  for (let i = 0; i < 20; i++) {
    const id = generateSubmissionId();
    assert.match(id, /^\d{7}$/);
  }
  assert.equal(generateSubmissionId(() => 0), '1000000');
  assert.equal(generateSubmissionId(() => 0.9999999), '9999999');
});

test('formatTimestamp formats YYYY-MM-DD HH:MM:SS cleanly', () => {
  const date = new Date(2026, 11, 13, 21, 42, 5);
  assert.equal(formatTimestamp(date), '2026-12-13 21:42:05');
});

test('getGradeInfo maps similarity thresholds to A/B/C/D accurately', () => {
  assert.equal(getGradeInfo(0).grade, 'A');
  assert.equal(getGradeInfo(3).grade, 'A');
  assert.equal(getGradeInfo(10).grade, 'A');
  assert.equal(getGradeInfo(11).grade, 'B');
  assert.equal(getGradeInfo(40).grade, 'B');
  assert.equal(getGradeInfo(41).grade, 'C');
  assert.equal(getGradeInfo(60).grade, 'C');
  assert.equal(getGradeInfo(61).grade, 'D');
  assert.equal(getGradeInfo(100).grade, 'D');
});

test('pie and donut geometry compute exact angles', () => {
  const pie = computePieGeometry(2, 1);
  assert.ok(Math.abs(pie.journalAngleDeg - 240) < 0.01);
  assert.ok(Math.abs(pie.internetAngleDeg - 120) < 0.01);

  const donut = computeDonutGeometry(23, 3);
  assert.ok(Math.abs(donut.wordsAngleDeg + donut.refBibAngleDeg - 360) < 0.01);
  assert.ok(donut.wordsAngleDeg > 300);

  assert.equal(getOverallSimilarity(2, 1), 3);
});

test('computeChartCalloutGeometry dynamically moves callouts and leader lines to track each slice midpoint', () => {
  const base = {
    cx: 147,
    cy: 106,
    viewWidth: 294,
    viewHeight: 212,
    anchorRadius: 34,
    elbowRadius: 64,
    leftBoxEndX: 66,
    rightBoxEndX: 236,
    minCenterY: 30,
    maxCenterY: 182,
  };

  // Default 0.65% Journal / 2.35% Internet -> Journal sits top-left, Internet sits bottom-right
  const defPie = computePieGeometry(0.65, 2.35);
  const defJournal = computeChartCalloutGeometry({
    ...base,
    startAngleDeg: defPie.internetAngleDeg,
    endAngleDeg: 360,
    fallbackSide: 'left',
    fallbackCenterY: 42,
  });
  const defInternet = computeChartCalloutGeometry({
    ...base,
    startAngleDeg: 0,
    endAngleDeg: defPie.internetAngleDeg,
    fallbackSide: 'right',
    fallbackCenterY: 170,
  });
  assert.equal(defJournal.side, 'left');
  assert.equal(defInternet.side, 'right');
  assert.ok(defJournal.boxTopPct < 35, 'Default Journal callout sits in top-left');
  assert.ok(defInternet.boxTopPct > 65, 'Default Internet callout sits in bottom-right');

  // Extreme 72% Journal / 2.35% Internet -> Internet moves UP to top-right sliver, Journal moves DOWN to bottom-left
  const extPie = computePieGeometry(72, 2.35);
  const extJournal = computeChartCalloutGeometry({
    ...base,
    startAngleDeg: extPie.internetAngleDeg,
    endAngleDeg: 360,
    fallbackSide: 'left',
    fallbackCenterY: 42,
  });
  const extInternet = computeChartCalloutGeometry({
    ...base,
    startAngleDeg: 0,
    endAngleDeg: extPie.internetAngleDeg,
    fallbackSide: 'right',
    fallbackCenterY: 42,
  });
  assert.equal(extInternet.side, 'right');
  assert.ok(extInternet.anchor.y < 106, 'Internet leader anchor points into top sliver');
  assert.ok(extInternet.boxTopPct < 30, 'Internet callout moves up to top-right');
  assert.equal(extJournal.side, 'left');
  assert.ok(extJournal.anchor.y > 106, 'Journal leader anchor points into bottom of large red slice');
  assert.ok(extJournal.boxTopPct > 70, 'Journal callout moves down to bottom-left');
  // Horizontal segment connects elbow cleanly to box edge
  assert.equal(extInternet.elbow.y, extInternet.boxEnd.y);
  assert.equal(extJournal.elbow.y, extJournal.boxEnd.y);

  // Zero-percent slice hides its leader line so it never points into the other slice
  const zeroSlice = computeChartCalloutGeometry({
    ...base,
    startAngleDeg: 0,
    endAngleDeg: 0,
    fallbackSide: 'right',
    fallbackCenterY: 42,
  });
  assert.equal(zeroSlice.visible, false);
});

test('syncSourcesToChartPercentages groups Publication and Internet Data', () => {
  const sources: MatchedSource[] = [
    { id: '1', similarityPercent: 2, matchedDomain: 'springeropen.com', location: 'Page 4', sourceType: 'Publication' },
    { id: '2', similarityPercent: 1, matchedDomain: 'ijeab.com', location: 'Page 5', sourceType: 'Internet Data' },
    { id: '3', similarityPercent: 3, matchedDomain: 'moam.info', location: 'Page 6', sourceType: 'Internet Data' },
  ];
  const synced = syncSourcesToChartPercentages(sources);
  assert.equal(synced.journalPercent, 2);
  assert.equal(synced.internetPercent, 4);
});

test('highlightEngine splits, updates, removes, and merges segments cleanly', () => {
  const initial: TextSegment[] = [{ id: 's1', text: 'Agricultural polysaccharide models improve irrigation accuracy.' }];
  // Selecting with a leading space (" polysaccharide") must start on 'p' and end with one trailing space ("polysaccharide ")
  const highlighted = applyHighlightRange(initial, 12, 27, 'pink', 4);
  assert.equal(highlighted.length, 3);
  assert.equal(highlighted[0].text, 'Agricultural ');
  assert.equal(highlighted[1].text, 'polysaccharide ');
  assert.equal(highlighted[1].highlightColor, 'pink');
  assert.equal(highlighted[1].sourceIndex, 4);
  assert.equal(highlighted[2].text, 'models improve irrigation accuracy.');

  const recolored = updateSegmentById(highlighted, highlighted[1].id, {
    highlightColor: 'blue',
    sourceIndex: 2,
  });
  assert.equal(recolored[1].highlightColor, 'blue');
  assert.equal(recolored[1].sourceIndex, 2);

  const removed = removeHighlightById(recolored, recolored[1].id);
  assert.equal(removed.length, 1);
  assert.equal(removed[0].text, 'Agricultural polysaccharide models improve irrigation accuracy.');
  assert.equal(removed[0].highlightColor, undefined);
});

test('autoHighlightBlocks cycles through all 4 DrillBit colors (pink, gray, rose, blue)', () => {
  const sampleSentences = [
    'Modern precision agriculture leverages soil moisture telemetry, meteorological forecasting, and adaptive irrigation scheduling to optimize crop yields across semi-arid basins.',
    'Comparative field trials demonstrated a statistically significant reduction in groundwater withdrawal while preserving biomass accumulation during critical vegetative stages.',
    'Dielectric sensor calibration curves established across sandy clay loam horizons minimized seasonal drift under elevated soil electrical conductivity conditions.',
    'Automated valve actuation synchronized with short-range evapotranspiration forecasts eliminated deep percolation losses below the active sixty centimeter root zone.',
  ];
  const blocks: DocBlock[] = sampleSentences.map((text, idx) => ({
    id: `p${idx + 1}`,
    type: 'paragraph',
    segments: [{ id: `s${idx + 1}`, text }],
  }));
  const sources: MatchedSource[] = [
    { id: '1', similarityPercent: 1, matchedDomain: 'ijeab.com', location: 'Page 3', sourceType: 'Internet Data' },
    { id: '2', similarityPercent: 1, matchedDomain: 'springeropen.com', location: 'Page 3', sourceType: 'Publication' },
    { id: '3', similarityPercent: 1, matchedDomain: 'moam.info', location: 'Page 4', sourceType: 'Publication' },
    { id: '4', similarityPercent: 1, matchedDomain: 'www.ripublication.com', location: 'Page 4', sourceType: 'Internet Data' },
  ];
  const result = autoHighlightBlocks(blocks, sources);
  const colors = result
    .filter((b): b is Extract<DocBlock, { type: 'paragraph' }> => b.type === 'paragraph')
    .flatMap((b) => b.segments)
    .filter((s) => Boolean(s.highlightColor))
    .map((s) => s.highlightColor);
  assert.deepEqual(colors, ['pink', 'gray', 'rose', 'blue']);
});

test('parseDocxArrayBuffer parses real DOCX XML including metadata, headings, tables, and embedded PNG images', async () => {
  const zip = new JSZip();
  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
     <cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
       <dc:title>Precision Irrigation Optimization via Edge Telemetry</dc:title>
       <dc:creator>Dr. Ananya Sharma</dc:creator>
     </cp:coreProperties>`
  );
  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8"?>
     <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
       <Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/figure1.png"/>
     </Relationships>`
  );
  // 1x1 transparent PNG bytes
  const tinyPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64'
  );
  zip.file('word/media/figure1.png', tinyPng);
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
     <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
       <w:body>
         <w:p>
           <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
           <w:r><w:t>1. Introduction</w:t></w:r>
         </w:p>
         <w:p>
           <w:r><w:t>Autonomous sensor networks reduce agricultural water consumption significantly.</w:t></w:r>
         </w:p>
         <w:p>
           <w:r><w:drawing><a:blip r:embed="rId7"/></w:drawing></w:r>
         </w:p>
         <w:tbl>
           <w:tr>
             <w:tc><w:p><w:r><w:t>Metric</w:t></w:r></w:p></w:tc>
             <w:tc><w:p><w:r><w:t>Value</w:t></w:r></w:p></w:tc>
           </w:tr>
           <w:tr>
             <w:tc><w:p><w:r><w:t>Water Saved</w:t></w:r></w:p></w:tc>
             <w:tc><w:p><w:r><w:t>28.4%</w:t></w:r></w:p></w:tc>
           </w:tr>
         </w:tbl>
       </w:body>
     </w:document>`
  );

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const parsed = await parseDocxArrayBuffer(bytes, 'irrigation_study.docx');

  assert.equal(parsed.title, 'Precision Irrigation Optimization via Edge Telemetry');
  assert.equal(parsed.authorName, 'Dr. Ananya Sharma');
  assert.equal(parsed.blocks.some((b) => b.type === 'heading'), true);
  assert.equal(parsed.blocks.some((b) => b.type === 'paragraph'), true);
  assert.equal(parsed.blocks.some((b) => b.type === 'table'), true);
  const imgBlock = parsed.blocks.find((b) => b.type === 'image');
  assert.ok(imgBlock && imgBlock.type === 'image');
  assert.ok(imgBlock.src.startsWith('data:image/png;base64,'));
  assert.equal(parsed.wordCount, calculateWordCount(parsed.blocks));
  assert.ok(parsed.wordCount >= 12);
});

test('paginateBlocks keeps headings attached to the following block (no orphan headings)', () => {
  const longText = 'word '.repeat(220).trim();
  const blocks: DocBlock[] = [
    { id: 'p1', type: 'paragraph', segments: [{ id: 's1', text: longText }] },
    { id: 'h2', type: 'heading', level: 2, segments: [{ id: 's2', text: '2. Next Section' }] },
    { id: 'p2', type: 'paragraph', segments: [{ id: 's3', text: 'Follow-up paragraph text.' }] },
  ];
  const pages = paginateBlocks(blocks, 360);
  assert.equal(pages.length, 2);
  assert.equal(pages[0][pages[0].length - 1].type, 'paragraph');
  assert.equal(pages[1][0].type, 'heading');
});

test('pdfExport helpers build db_report_<Author_Name>.pdf filenames and preserve A4 proportions', async () => {
  const { buildPdfFileName, computePdfImagePlacement } = await import('./pdfExport');
  const { buildAuthorReportFileName, buildQrReportUrl, parseQrRoute } = await import('./qrReport');

  assert.equal(buildPdfFileName('Muskan Shrestha'), 'db_report_Muskan_Shrestha.pdf');
  assert.equal(buildAuthorReportFileName('  Muskan   Shrestha  '), 'db_report_Muskan_Shrestha.pdf');
  assert.equal(buildAuthorReportFileName('Dr. R. K. Verma / S. Nair'), 'db_report_Dr_R_K_Verma_S_Nair.pdf');
  assert.equal(buildAuthorReportFileName(''), 'db_report_Author.pdf');

  const qrUrl = buildQrReportUrl(
    'https://example.com',
    {
      submissionId: '5628042',
      authorName: 'Muskan Shrestha',
      title: 'Comparative Study Of Soil Quality',
    },
    3
  );
  const parsed = new URL(qrUrl);
  assert.equal(parsed.pathname, '/qr/5628042/db_report_Muskan_Shrestha.pdf');
  assert.equal(parsed.search, '');
  const route = parseQrRoute(parsed.pathname, '?author=Muskan+Shrestha&sim=3');
  assert.ok(route);
  assert.equal(route.submissionId, '5628042');
  assert.equal(route.fileName, 'db_report_Muskan_Shrestha.pdf');
  assert.equal(route.authorFromQuery, 'Muskan Shrestha');
  assert.equal(route.similarityFromQuery, 3);

  // Server-side PDF builder generates a valid PDF even without pre-cached canvas bytes
  const { buildServerDrillBitPdf, extractPlainParagraphsFromHtml, inferAuthorNameFromFileName } =
    await import('./serverPdfBuilder');
  assert.equal(inferAuthorNameFromFileName('db_report_Muskan_Shrestha.pdf'), 'Muskan Shrestha');
  assert.deepEqual(
    extractPlainParagraphsFromHtml(
      '<p>Hello <span class="highlight-pink"><sup class="source-sup">2</sup>world</span></p>'
    ),
    ['Hello world']
  );
  const serverPdf = buildServerDrillBitPdf(undefined, {
    submissionId: '5628042',
    fileName: 'db_report_Muskan_Shrestha.pdf',
  });
  assert.ok(Buffer.isBuffer(serverPdf));
  assert.ok(serverPdf.length > 1500);
  assert.equal(serverPdf.subarray(0, 5).toString('ascii'), '%PDF-');

  // Exact A4 aspect ratio (794x1123 at 96dpi) maps to full 210x297mm
  const exact = computePdfImagePlacement(794, 1123);
  assert.equal(exact.widthMm, 210);
  assert.equal(exact.heightMm, 297);
  assert.equal(exact.x, 0);
  assert.equal(exact.y, 0);

  // Taller-than-A4 sheet fits height cleanly and centers horizontally
  const tall = computePdfImagePlacement(794, 1400);
  assert.equal(tall.heightMm, 297);
  assert.ok(tall.widthMm < 210);
  assert.ok(tall.x > 0);
});

test('docPageEditor converts blocks to pages, counts words excluding badges, clears & auto-highlights, splits pages, and sanitizes HTML', async () => {
  const {
    blocksToDocPages,
    countWordsFromHtml,
    countWordsAndPages,
    clearHighlightsInHtml,
    autoHighlightHtmlPages,
    splitHtmlAtMarker,
    sanitizeDocHtml,
    createBlankDocPage,
  } = await import('./docPageEditor');

  const sampleBlocks: DocBlock[] = [
    { id: 'h1', type: 'heading', level: 1, segments: [{ id: 's1', text: '1. Introduction' }] },
    {
      id: 'p1',
      type: 'paragraph',
      segments: [
        { id: 's2', text: 'Precision agriculture leverages ' },
        { id: 's3', text: 'soil moisture telemetry', highlightColor: 'pink', sourceIndex: 1 },
        { id: 's4', text: ' and automated scheduling across semi-arid basins to optimize irrigation efficiency consistently.' },
      ],
    },
    {
      id: 't1',
      type: 'table',
      rows: [
        ['Zone', 'Yield'],
        ['North', '4.2t'],
      ],
    },
  ];

  const pages = blocksToDocPages(sampleBlocks);
  assert.equal(pages.length, 1);
  assert.ok(pages[0].html.includes('highlight-pink'));
  assert.ok(pages[0].html.includes('data-source-index="1"'));
  assert.ok(pages[0].html.includes('<table class="doc-table">'));

  // Word counting ignores superscript source badge digits
  const wordsWithBadge = countWordsFromHtml(
    '<p class="doc-p">Alpha <span class="highlight-pink" data-highlight-span="true"><sup class="source-sup">4</sup>beta gamma</span> delta</p>'
  );
  assert.equal(wordsWithBadge, 4);

  // Page + word calculation includes Page 1 Summary + Page 2 Sources
  const totals = countWordsAndPages([pages[0], createBlankDocPage('Five extra words added here')]);
  assert.equal(totals.totalPages, 4);
  assert.equal(totals.totalWords, countWordsFromHtml(pages[0].html) + 5);

  // Clear highlights unwraps spans & strips badges while preserving text
  const cleared = clearHighlightsInHtml(pages[0].html);
  assert.equal(cleared.includes('highlight-pink'), false);
  assert.equal(cleared.includes('source-sup'), false);
  assert.ok(cleared.includes('soil moisture telemetry'));

  // Auto-highlight re-applies highlights cleanly on plain paragraphs
  const rehighlighted = autoHighlightHtmlPages([{ id: 'p-1', html: cleared }], 4);
  assert.ok(rehighlighted[0].html.includes('data-highlight-span="true"'));
  assert.ok(rehighlighted[0].html.includes('class="source-sup"'));

  // Mid-paragraph page break closes and reopens paragraph tags cleanly
  const split = splitHtmlAtMarker(
    '<p class="doc-p">First sentence.<span data-page-break-marker="pb-1"></span> Second sentence.</p>',
    'pb-1'
  );
  assert.equal(split.beforeHtml, '<p class="doc-p">First sentence.</p>');
  assert.equal(split.afterHtml, '<p class="doc-p">Second sentence.</p>');

  // Sanitizer strips script/event handlers while preserving DrillBit highlight spans
  const dirty =
    '<p class="doc-p" onclick="alert(1)"><span class="highlight-blue" data-highlight-span="true">Safe</span><script>evil()</script></p>';
  const clean = sanitizeDocHtml(dirty);
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.ok(clean.includes('highlight-blue'));
});

test('headings and References/Bibliography sections are never highlighted in blocks or multi-page HTML', async () => {
  const {
    isReferenceHeadingText,
    isHeadingLikeParagraph,
    isStandaloneReferenceEntryText,
  } = await import('./highlightEngine');
  const { autoHighlightHtmlPages, htmlContainsReferenceHeading } = await import('./docPageEditor');

  assert.equal(isReferenceHeadingText('References'), true);
  assert.equal(isReferenceHeadingText('5. REFERENCES:'), true);
  assert.equal(isReferenceHeadingText('Bibliography'), true);
  assert.equal(isReferenceHeadingText('Works Cited'), true);
  assert.equal(isReferenceHeadingText('1. Introduction'), false);

  assert.equal(isHeadingLikeParagraph('1. Introduction', false), true);
  assert.equal(isHeadingLikeParagraph('2.1 Soil Moisture Sampling Protocol', true), true);
  assert.equal(isStandaloneReferenceEntryText('[1] Verma, R. K. (2024). Telemetry study.'), true);
  assert.equal(
    isStandaloneReferenceEntryText('Patel, N., & Deshmukh, A. (2023). Irrigation paper.'),
    true
  );

  const sources: MatchedSource[] = [
    { id: '1', similarityPercent: 1, matchedDomain: 'ijeab.com', location: 'Page 3', sourceType: 'Internet Data' },
    { id: '2', similarityPercent: 1, matchedDomain: 'springeropen.com', location: 'Page 3', sourceType: 'Publication' },
  ];

  const blocks: DocBlock[] = [
    {
      id: 'h-title',
      type: 'heading',
      level: 1,
      segments: [
        {
          id: 'sh1',
          text: 'Comprehensive Longitudinal Heading Exceeding Seventy Five Characters In Total Length For Testing',
          bold: true,
        },
      ],
    },
    {
      id: 'p-bold-heading',
      type: 'paragraph',
      segments: [
        {
          id: 'spb',
          text: '2.1 Detailed Experimental Site Characterization And Soil Profile Classification Section',
          bold: true,
        },
      ],
    },
    {
      id: 'p-body',
      type: 'paragraph',
      segments: [
        {
          id: 'sbody',
          text: 'Automated capacitive telemetry probes monitored volumetric soil water content across twelve experimental subplots during the winter cropping season.',
        },
      ],
    },
    {
      id: 'h-ref',
      type: 'heading',
      level: 2,
      segments: [{ id: 'shref', text: 'References', bold: true }],
    },
    {
      id: 'p-ref-1',
      type: 'paragraph',
      segments: [
        {
          id: 'sref1',
          text: 'Allen, R. G., Pereira, L. S., Raes, D., & Smith, M. (2021). Crop evapotranspiration guidelines for computing crop water requirements across semi-arid irrigation basins worldwide.',
        },
      ],
    },
    {
      id: 'p-ref-2',
      type: 'paragraph',
      segments: [
        {
          id: 'sref2',
          text: 'Plain prose style bibliographic entry appearing after the References heading that is over one hundred characters long and must never be highlighted.',
        },
      ],
    },
  ];

  const blockResult = autoHighlightBlocks(blocks, sources);
  // Headings & bold heading-like paragraphs must have zero highlights
  assert.equal(
    blockResult[0].type === 'heading' && blockResult[0].segments.some((s) => Boolean(s.highlightColor)),
    false
  );
  assert.equal(
    blockResult[1].type === 'paragraph' && blockResult[1].segments.some((s) => Boolean(s.highlightColor)),
    false
  );
  // Normal body paragraph IS highlighted
  assert.equal(
    blockResult[2].type === 'paragraph' && blockResult[2].segments.some((s) => Boolean(s.highlightColor)),
    true
  );
  // References heading and ALL entries after it must have ZERO highlights
  assert.equal(
    blockResult[3].type === 'heading' && blockResult[3].segments.some((s) => Boolean(s.highlightColor)),
    false
  );
  assert.equal(
    blockResult[4].type === 'paragraph' && blockResult[4].segments.some((s) => Boolean(s.highlightColor)),
    false
  );
  assert.equal(
    blockResult[5].type === 'paragraph' && blockResult[5].segments.some((s) => Boolean(s.highlightColor)),
    false
  );

  // Multi-page HTML test: References starts on Page 1 and continues onto Page 2
  const page1Html = [
    '<h2 class="doc-h1"><strong>A Very Long Title Heading That Contains More Than Seventy Five Characters Across Multiple Words</strong></h2>',
    '<p class="doc-p"><strong>2. Methodology Overview And Experimental Calibration Procedures Across Field Plots</strong></p>',
    '<p class="doc-p">Automated capacitive telemetry probes monitored volumetric soil water content across twelve experimental subplots during the winter cropping season.</p>',
    '<h3 class="doc-h2"><strong>References</strong></h3>',
    '<p class="doc-p">[1] Allen, R. G., Pereira, L. S., &amp; Smith, M. (2021). Crop evapotranspiration guidelines across semi-arid irrigation basins worldwide.</p>',
  ].join('\n');

  const page2Html = [
    '<p class="doc-p">Continuation reference entry on the next page that looks like long prose text over one hundred characters long and must never receive any highlight.</p>',
  ].join('\n');

  assert.equal(htmlContainsReferenceHeading(page1Html), true);
  assert.equal(htmlContainsReferenceHeading(page2Html), false);

  const htmlResult = autoHighlightHtmlPages(
    [
      { id: 'pg-1', html: page1Html },
      { id: 'pg-2', html: page2Html },
    ],
    4
  );

  // Page 1: Body paragraph gets highlighted, headings & reference entry do NOT
  assert.ok(htmlResult[0].html.includes('data-highlight-span="true"'));
  const h2Match = htmlResult[0].html.match(/<h2[\s\S]*?<\/h2>/i)?.[0] || '';
  assert.equal(h2Match.includes('data-highlight-span'), false);
  const afterRef = htmlResult[0].html.split(/References<\/strong><\/h3>/i)[1] || '';
  assert.equal(afterRef.includes('data-highlight-span'), false);

  // Page 2 (continuation of References): ZERO highlights
  assert.equal(htmlResult[1].html.includes('data-highlight-span'), false);
});

test('parsePdfArrayBuffer parses real multi-page PDF documents with metadata, headings, paragraphs, and reference exclusion', async () => {
  const { jsPDF } = await import('jspdf');
  const { parsePdfArrayBuffer } = await import('./pdfParser');

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setProperties({
    title: 'Soil Salinity Assessment Across Irrigated River Basins',
    author: 'Muskan Shrestha',
  });

  // Page 1: Title, Introduction heading, and body paragraph
  doc.setFont('times', 'bold');
  doc.setFontSize(16);
  doc.text('Soil Salinity Assessment Across Irrigated River Basins', 60, 72);

  doc.setFont('times', 'bold');
  doc.setFontSize(13);
  doc.text('1. Introduction', 60, 112);

  doc.setFont('times', 'normal');
  doc.setFontSize(11);
  doc.text(
    [
      'Electrical conductivity and soil pH represent critical physicochemical indicators for evaluating',
      'long-term agricultural productivity across diverse land-use zones. In this investigation, field',
      'samples were collected across cultivated, fallow, and forest boundary plots to quantify seasonal',
      'salinity accumulation and moisture retention dynamics accurately.',
    ],
    60,
    136
  );

  // Page 2: References section
  doc.addPage();
  doc.setFont('times', 'bold');
  doc.setFontSize(13);
  doc.text('References', 60, 72);

  doc.setFont('times', 'normal');
  doc.setFontSize(11);
  doc.text(
    [
      '[1] Sharma, R., & Verma, K. (2023). Comparative evaluation of soil electrical conductivity and',
      'organic carbon retention across alluvial farmlands. Journal of Soil Science, 45, 112-128.',
    ],
    60,
    98
  );

  const pdfBytes = new Uint8Array(doc.output('arraybuffer'));
  const parsed = await parsePdfArrayBuffer(pdfBytes, 'soil_salinity_study.pdf');

  assert.equal(parsed.title, 'Soil Salinity Assessment Across Irrigated River Basins');
  assert.equal(parsed.authorName, 'Muskan Shrestha');
  assert.equal(parsed.pageCount, 2);
  assert.ok(parsed.wordCount >= 40);

  const headings = parsed.blocks.filter((b) => b.type === 'heading');
  assert.ok(headings.length >= 2);
  assert.ok(
    headings.some((h) => h.type === 'heading' && h.segments.map((s) => s.text).join('').includes('References'))
  );

  // Verify autoHighlightBlocks highlights body paragraph but NEVER headings or References
  const sources: MatchedSource[] = [
    { id: '1', similarityPercent: 2, matchedDomain: 'springeropen.com', location: 'Page 3', sourceType: 'Publication' },
  ];
  const highlighted = autoHighlightBlocks(parsed.blocks, sources);

  const bodyHighlighted = highlighted.some(
    (b) =>
      b.type === 'paragraph' &&
      b.segments.map((s) => s.text).join('').includes('Electrical conductivity') &&
      b.segments.some((s) => Boolean(s.highlightColor))
  );
  assert.equal(bodyHighlighted, true);

  const anyHeadingHighlighted = highlighted.some(
    (b) => b.type === 'heading' && b.segments.some((s) => Boolean(s.highlightColor))
  );
  assert.equal(anyHeadingHighlighted, false);

  const refHighlighted = highlighted.some(
    (b) =>
      b.type === 'paragraph' &&
      b.segments.map((s) => s.text).join('').includes('Sharma, R.') &&
      b.segments.some((s) => Boolean(s.highlightColor))
  );
  assert.equal(refHighlighted, false);

  // Invalid bytes must fail with a clear error
  await assert.rejects(
    () => parsePdfArrayBuffer(new Uint8Array([1, 2, 3, 4, 5, 6]), 'bad.pdf'),
    /Invalid PDF/i
  );
});



