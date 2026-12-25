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
  const longText = 'word '.repeat(300).trim();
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

test('pdfExport helpers build db_report_<Author_Name>.pdf filenames, adapt pixelRatio, and preserve A4/Letter proportions', async () => {
  const {
    buildPdfFileName,
    chooseAdaptivePdfPixelRatio,
    computePdfImagePlacement,
    haveDocPagesChanged,
    LETTER_WIDTH_MM,
    LETTER_HEIGHT_MM,
  } = await import('./pdfExport');
  const { buildAuthorReportFileName, buildQrReportUrl, parseQrRoute } = await import('./qrReport');

  assert.equal(buildPdfFileName('Muskan Shrestha'), 'db_report_Muskan_Shrestha.pdf');
  assert.equal(buildAuthorReportFileName('  Muskan   Shrestha  '), 'db_report_Muskan_Shrestha.pdf');
  assert.equal(buildAuthorReportFileName('Dr. R. K. Verma / S. Nair'), 'db_report_Dr_R_K_Verma_S_Nair.pdf');
  assert.equal(buildAuthorReportFileName(''), 'db_report_Author.pdf');

  assert.equal(chooseAdaptivePdfPixelRatio(4), 3.125);
  assert.equal(chooseAdaptivePdfPixelRatio(12), 3.125);
  assert.equal(chooseAdaptivePdfPixelRatio(28), 3.125);

  assert.equal(
    haveDocPagesChanged(
      [{ id: 'p1', html: '<p>Hello</p>' }],
      [{ id: 'p1', html: '<p>Hello</p>' }]
    ),
    false
  );
  assert.equal(
    haveDocPagesChanged(
      [{ id: 'p1', html: '<p>Hello</p>' }],
      [{ id: 'p1', html: '<p>Edited</p>' }]
    ),
    true
  );

  const letterExact = computePdfImagePlacement(816, 1056, LETTER_WIDTH_MM, LETTER_HEIGHT_MM);
  assert.equal(letterExact.widthMm, 215.9);
  assert.equal(letterExact.heightMm, 279.4);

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

test('plagiarismMatcher sanitizes domains, deduplicates websites strictly, and parses Gemini JSON', async () => {
  const {
    dedupeSourcesByDomain,
    extractCleanDomain,
    normalizeDomainKey,
    parseGeminiPlagiarismJson,
  } = await import('./plagiarismMatcher');

  assert.equal(extractCleanDomain('https://www.sciencedirect.com/science/article/pii/S0378'), 'sciencedirect.com');
  assert.equal(extractCleanDomain('https://pmc.ncbi.nlm.nih.gov/articles/PMC12345/'), 'pmc.ncbi.nlm.nih.gov');
  assert.equal(extractCleanDomain('javascript:alert(1)'), '');
  assert.equal(extractCleanDomain('http://localhost:3000/test'), '');
  assert.equal(extractCleanDomain('https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc'), '');
  assert.equal(normalizeDomainKey('www.MDPI.com'), 'mdpi.com');

  const deduped = dedupeSourcesByDomain(
    [
      { matchedDomain: 'https://www.mdpi.com/2073-4441/15/1/1', sourceType: 'Publication', similarityPercent: 2, matchedPhrases: ['adaptive root-zone scheduling significantly reduces'] },
      { matchedDomain: 'mdpi.com', sourceType: 'Publication', similarityPercent: 1, matchedPhrases: ['duplicate site should be dropped'] },
      { matchedDomain: 'springeropen.com', sourceType: 'Publication', similarityPercent: 1, matchedPhrases: ['already existing site should be dropped'] },
      { matchedDomain: 'ieeexplore.ieee.org', sourceType: 'Publication', similarityPercent: 2, matchedPhrases: ['sub-gigahertz wireless telemetry and solar-harvesting microcontrollers'] },
      { matchedDomain: 'fao.org', sourceType: 'Internet Data', similarityPercent: 1, matchedPhrases: ['global freshwater withdrawals in arid basins'] },
    ],
    ['www.springeropen.com'],
    10
  );

  assert.equal(deduped.length, 3);
  assert.deepEqual(
    deduped.map((d) => d.matchedDomain),
    ['mdpi.com', 'ieeexplore.ieee.org', 'fao.org']
  );

  const fenced = 'Here is the result:\n```json\n{"sources":[{"domain":"nature.com"}]}\n```';
  const parsed = parseGeminiPlagiarismJson<{ sources: Array<{ domain: string }> }>(fenced);
  assert.equal(parsed?.sources?.[0]?.domain, 'nature.com');
});

test('plagiarismMatcher applies real plagiarism highlights with exact badge numbers, trailing-space rule, and heading/reference exclusion', async () => {
  const {
    applyRealPlagiarismHighlightsToPages,
    extractEligibleParagraphsFromPages,
  } = await import('./plagiarismMatcher');

  const pages = [
    {
      id: 'p1',
      html: [
        '<h2 class="doc-h1"><strong>Adaptive Soil Moisture Telemetry and Predictive Irrigation Scheduling</strong></h2>',
        '<p class="doc-p">Freshwater scarcity across semi-arid agricultural corridors requires closed-loop irrigation scheduling to reduce groundwater depletion across wheat plots.</p>',
        '<p class="doc-p">Recent advances in sub-gigahertz wireless telemetry and solar-harvesting microcontrollers allow multipoint dielectric profiling across sandy clay loam beds.</p>',
        '<h3 class="doc-h2"><strong>References</strong></h3>',
        '<p class="doc-p">[1] Allen, R. G. (2021). Adaptive Soil Moisture Telemetry and closed-loop irrigation scheduling in semi-arid basins.</p>',
      ].join('\n'),
    },
  ];

  const eligible = extractEligibleParagraphsFromPages(pages);
  assert.equal(eligible.length, 2);
  assert.equal(eligible.some((p) => p.text.includes('Allen, R. G.')), false);

  const { pages: highlighted, appliedCount, matchedLocationsBySource } =
    applyRealPlagiarismHighlightsToPages(
      pages,
      [
        // Attempting to match heading text must NOT highlight the heading
        { phrase: 'Adaptive Soil Moisture Telemetry and Predictive Irrigation', sourceRank: 1 },
        // Real body matches
        { phrase: 'closed-loop irrigation scheduling to reduce groundwater depletion', sourceRank: 5 },
        { phrase: 'sub-gigahertz wireless telemetry and solar-harvesting microcontrollers', sourceRank: 8 },
        // Attempting to match reference entry must NOT highlight references
        { phrase: 'Allen, R. G. (2021). Adaptive Soil Moisture Telemetry', sourceRank: 9 },
      ],
      10,
      false
    );

  assert.equal(appliedCount, 2);
  assert.equal(matchedLocationsBySource.get(5), 'Page 3');
  assert.equal(matchedLocationsBySource.get(8), 'Page 3');

  const html = highlighted[0].html;
  // Heading and References must remain completely unhighlighted
  const h2Part = html.match(/<h2[\s\S]*?<\/h2>/i)?.[0] || '';
  assert.equal(h2Part.includes('data-highlight-span'), false);
  const afterRef = html.split(/References<\/strong><\/h3>/i)[1] || '';
  assert.equal(afterRef.includes('data-highlight-span'), false);

  // Rank 5 -> pink (index 4 % 4 = 0), Rank 8 -> blue (index 7 % 4 = 3)
  assert.ok(html.includes('class="highlight-pink"'));
  assert.ok(html.includes('data-source-index="5">5</sup>closed-loop irrigation scheduling to reduce groundwater depletion </span>'));
  assert.ok(html.includes('class="highlight-blue"'));
  assert.ok(html.includes('data-source-index="8">8</sup>sub-gigahertz wireless telemetry and solar-harvesting microcontrollers </span>'));
});

test('plagiarismMatcher reconstructs OpenAlex abstracts and ranks real overlapping web sources without duplicates', async () => {
  const {
    extractTopicKeywords,
    rankAndMatchRealSources,
    reconstructOpenAlexAbstract,
  } = await import('./plagiarismMatcher');

  const abstract = reconstructOpenAlexAbstract({
    Adaptive: [0],
    soil: [1],
    moisture: [2],
    telemetry: [3],
    reduces: [4],
    groundwater: [5],
    extraction: [6],
    in: [7],
    wheat: [8],
    plots: [9],
  });
  assert.equal(abstract, 'Adaptive soil moisture telemetry reduces groundwater extraction in wheat plots');

  const keywords = extractTopicKeywords(
    'Adaptive Soil Moisture Telemetry and Predictive Irrigation Scheduling',
    ['Capacitive soil moisture telemetry reduces groundwater extraction across semi-arid wheat plots.'],
    6
  );
  assert.ok(keywords.includes('moisture'));
  assert.ok(keywords.includes('irrigation'));

  const paragraphs = [
    'Experimental validation confirmed that adaptive soil moisture telemetry reduces groundwater extraction in wheat plots across semi-arid basins.',
    'Low-power LoRaWAN wireless telemetry networks continuously monitor volumetric dielectric soil moisture profiles across sandy clay loam fields.',
  ];

  const ranked = rankAndMatchRealSources(
    [
      {
        domain: 'mdpi.com',
        url: 'https://www.mdpi.com/2073-4441/15/1/100',
        title: 'Adaptive soil moisture telemetry reduces groundwater extraction',
        abstractText: abstract,
      },
      {
        domain: 'www.mdpi.com',
        url: 'https://www.mdpi.com/duplicate',
        title: 'Duplicate domain must be ignored',
        abstractText: 'Duplicate entry',
      },
      {
        domain: 'ieeexplore.ieee.org',
        url: 'https://ieeexplore.ieee.org/document/99999',
        title: 'Low-power LoRaWAN wireless telemetry networks for soil moisture',
        abstractText: 'Wireless telemetry networks continuously monitor volumetric dielectric soil moisture profiles in loam fields.',
      },
      {
        domain: 'existing-site.org',
        url: 'https://existing-site.org/paper',
        title: 'Already listed site must be excluded',
        abstractText: abstract,
      },
    ],
    paragraphs,
    ['existing-site.org'],
    10
  );

  assert.equal(ranked.length, 2);
  const mdpi = ranked.find((r) => r.matchedDomain === 'mdpi.com');
  const ieee = ranked.find((r) => r.matchedDomain === 'ieeexplore.ieee.org');
  assert.ok(mdpi);
  assert.ok(ieee);
  assert.ok(mdpi.matchedPhrases.length >= 1);
  assert.ok(ieee.matchedPhrases.length >= 1);
  assert.ok(mdpi.matchedPhrases[0].toLowerCase().includes('moisture telemetry'));
  assert.ok(ieee.matchedPhrases[0].toLowerCase().includes('lorawan'));
});

test('aiReportEngine computes exact AI/Human pie geometry, [Pages, Sentences, Words], filenames, and excludes References from cyan AI highlights', async () => {
  const {
    autoDetectAiHighlightsOnPages,
    blocksToAiDocPages,
    buildAiPdfFileName,
    clearAiHighlightsInHtml,
    computeAiPercentageFromPages,
    computeAiPieGeometry,
    countAiPagesSentencesWords,
    formatAiPiePercent,
  } = await import('./aiReportEngine');

  // Pie geometry & formatting
  const pie = computeAiPieGeometry(18);
  assert.equal(pie.aiPercent, 18);
  assert.equal(pie.humanPercent, 82);
  assert.ok(Math.abs(pie.aiAngleDeg - 64.8) < 0.01);
  assert.ok(Math.abs(pie.humanAngleDeg - 295.2) < 0.01);
  assert.equal(formatAiPiePercent(18), '18.0');
  assert.equal(formatAiPiePercent(82), '82.0');

  // PDF filename helper
  assert.equal(buildAiPdfFileName('Muskan Shrestha'), 'db_ai_report_Muskan_Shrestha.pdf');
  assert.equal(buildAiPdfFileName(''), 'db_ai_report_Author.pdf');

  // Blocks -> dense sentence-per-line DrillBit AI pages
  const blocks: DocBlock[] = [
    {
      id: 'b1',
      type: 'paragraph',
      segments: [
        {
          id: 's1',
          text: 'Introduction: On the Earth surface soil is one of the vital natural resources for ecological balance and sustainability. Further, soil can regulate ecological processes and determine microbial activity across diverse agricultural basins.',
        },
      ],
    },
    {
      id: 'b2',
      type: 'paragraph',
      segments: [
        {
          id: 's2',
          text: 'Conclusion: This study exhibits the correlation between different land uses and soil quality. The results of this study provide important insights for appropriate land management and environmental protection.',
        },
      ],
    },
    {
      id: 'b3',
      type: 'paragraph',
      segments: [
        {
          id: 's3',
          text: 'Reference: Abebe, T., & Bekele, G. (2021). Soil quality indicators under varying land-use systems. Soil Systems, 5(4), 72.',
        },
      ],
    },
  ];

  const aiPages = blocksToAiDocPages(blocks);
  assert.equal(aiPages.length, 1);

  const counts = countAiPagesSentencesWords(aiPages);
  // Page 1 Summary + 1 Body page = 2 total pages (NO Matched Sources page)
  assert.equal(counts.totalPages, 2);
  assert.ok(counts.totalSentences >= 4);
  assert.ok(counts.totalWords >= 50);

  // Auto-detect AI highlights calibrated to 50% must highlight body lines and NEVER highlight References
  const detected = autoDetectAiHighlightsOnPages(aiPages, 50);
  assert.ok(detected.highlightedSentences >= 2);
  assert.ok(detected.pages[0].html.includes('class="highlight-ai"'));
  assert.ok(detected.pages[0].html.includes('data-ai-highlight="true"'));
  assert.equal(detected.pages[0].html.includes('source-sup'), false);

  const refPart = detected.pages[0].html.split(/Reference:/i)[1] || '';
  assert.equal(refPart.includes('data-ai-highlight'), false);

  // Percentage calculation from highlighted spans returns positive AI %
  const computedPct = computeAiPercentageFromPages(detected.pages);
  assert.ok(computedPct > 20 && computedPct <= 100);

  // Clear highlights removes all cyan spans while keeping text intact
  const cleared = clearAiHighlightsInHtml(detected.pages[0].html);
  assert.equal(cleared.includes('data-ai-highlight'), false);
  assert.ok(cleared.includes('ecological balance and sustainability'));
});

test('combinedReportSync keeps Plagiarism and AI Submission ID, Date, and metadata identical and builds 2 separate PDF filenames', async () => {
  const {
    applySharedMetadataPatch,
    buildCombinedPdfFileNames,
    createInitialCombinedState,
    refreshSharedSubmissionDate,
    regenerateSharedSubmissionId,
  } = await import('./combinedReportSync');

  const fixedDate = new Date(2026, 4, 11, 13, 23, 28);
  const initial = createInitialCombinedState(() => 0.5, fixedDate);

  // Initial state shares exact same Submission ID, Date, Author, Title, Submitted By, Document type, Language
  assert.equal(initial.plagiarism.metadata.submissionId, initial.ai.metadata.submissionId);
  assert.equal(initial.plagiarism.metadata.submissionDate, '2026-05-11 13:23:28');
  assert.equal(initial.ai.metadata.submissionDate, '2026-05-11 13:23:28');
  assert.equal(initial.plagiarism.metadata.authorName, initial.ai.metadata.authorName);
  assert.equal(initial.plagiarism.metadata.title, initial.ai.metadata.title);
  assert.equal(initial.plagiarism.databaseSettings.language, initial.ai.metadata.language);

  // Editing shared metadata updates BOTH reports atomically
  const patched = applySharedMetadataPatch(initial, {
    authorName: 'Muskan Shrestha',
    submissionId: '5628042',
    language: 'English (UK)',
  });
  assert.equal(patched.plagiarism.metadata.authorName, 'Muskan Shrestha');
  assert.equal(patched.ai.metadata.authorName, 'Muskan Shrestha');
  assert.equal(patched.plagiarism.metadata.submissionId, '5628042');
  assert.equal(patched.ai.metadata.submissionId, '5628042');
  assert.equal(patched.plagiarism.databaseSettings.language, 'English (UK)');
  assert.equal(patched.ai.metadata.language, 'English (UK)');

  // Regenerating ID & refreshing Date updates BOTH reports identically
  const newIdState = regenerateSharedSubmissionId(patched, () => 0.123456);
  assert.equal(newIdState.plagiarism.metadata.submissionId, newIdState.ai.metadata.submissionId);
  assert.notEqual(newIdState.plagiarism.metadata.submissionId, '5628042');

  const laterDate = new Date(2026, 11, 15, 9, 30, 45);
  const newDateState = refreshSharedSubmissionDate(newIdState, laterDate);
  assert.equal(newDateState.plagiarism.metadata.submissionDate, '2026-12-15 09:30:45');
  assert.equal(newDateState.ai.metadata.submissionDate, '2026-12-15 09:30:45');

  // 2 separate official PDF filenames
  const files = buildCombinedPdfFileNames('Muskan Shrestha');
  assert.equal(files.plagiarismFileName, 'db_report_Muskan_Shrestha.pdf');
  assert.equal(files.aiFileName, 'db_ai_report_Muskan_Shrestha.pdf');
});

test('highlightScaler increases and decreases Plagiarism and AI highlighted words proportionally with percentage changes while excluding headings and References', async () => {
  const {
    countAiHighlightedWords,
    countPlagiarismHighlightedWords,
    scaleAiHighlightsToPercent,
    scalePlagiarismHighlightsToPercent,
  } = await import('./highlightScaler');
  const { createInitialCombinedState } = await import('./combinedReportSync');

  const initial = createInitialCombinedState();
  const plagPages = initial.plagiarism.docPages;
  const aiPages = initial.ai.docPages;
  const sources = initial.plagiarism.matchedSources;

  // 1. Plagiarism scaling: 0% -> 5% -> 25% -> 60% -> 10% -> 0%
  const p0 = scalePlagiarismHighlightsToPercent(plagPages, 0, sources);
  const p5 = scalePlagiarismHighlightsToPercent(plagPages, 5, sources);
  const p25 = scalePlagiarismHighlightsToPercent(plagPages, 25, sources);
  const p60 = scalePlagiarismHighlightsToPercent(plagPages, 60, sources);
  const p10Down = scalePlagiarismHighlightsToPercent(p60.pages, 10, sources);
  const p0Down = scalePlagiarismHighlightsToPercent(p10Down.pages, 0, sources);

  assert.equal(countPlagiarismHighlightedWords(p0.pages), 0);
  assert.ok(p5.highlightedWords > 0);
  assert.ok(p25.highlightedWords > p5.highlightedWords);
  assert.ok(p60.highlightedWords > p25.highlightedWords);
  assert.ok(p10Down.highlightedWords < p60.highlightedWords);
  assert.ok(p10Down.highlightedWords > p5.highlightedWords);
  assert.equal(countPlagiarismHighlightedWords(p0Down.pages), 0);

  // Even at 60% similarity, headings and References must NEVER be highlighted
  const p60Joined = p60.pages.map((p) => p.html).join('\n');
  assert.equal(/<(h[1-6])\b[^>]*>(?:(?!<\/\1>)[\s\S])*?data-highlight-span="true"/i.test(p60Joined), false);
  const plagRefPart = p60Joined.split(/References/i)[1] || '';
  assert.equal(plagRefPart.includes('data-highlight-span="true"'), false);

  // 2. AI scaling: 0% -> 10% -> 40% -> 80% -> 15% -> 0%
  const a0 = scaleAiHighlightsToPercent(aiPages, 0);
  const a10 = scaleAiHighlightsToPercent(aiPages, 10);
  const a40 = scaleAiHighlightsToPercent(aiPages, 40);
  const a80 = scaleAiHighlightsToPercent(aiPages, 80);
  const a15Down = scaleAiHighlightsToPercent(a80.pages, 15);
  const a0Down = scaleAiHighlightsToPercent(a15Down.pages, 0);

  assert.equal(countAiHighlightedWords(a0.pages), 0);
  assert.ok(a10.highlightedWords > 0);
  assert.ok(a40.highlightedWords > a10.highlightedWords);
  assert.ok(a80.highlightedWords > a40.highlightedWords);
  assert.ok(a15Down.highlightedWords < a80.highlightedWords);
  assert.ok(a15Down.highlightedWords > a10.highlightedWords);
  assert.equal(countAiHighlightedWords(a0Down.pages), 0);

  // Even at 80% AI, References must NEVER be highlighted and NO red source badges appear
  const a80Joined = a80.pages.map((p) => p.html).join('\n');
  assert.equal(a80Joined.includes('source-sup'), false);
  const aiRefPart = a80Joined.split(/References/i)[1] || '';
  assert.equal(aiRefPart.includes('data-ai-highlight="true"'), false);
});

test('turnitinEngine formats Turnitin IDs, timestamps, <1% labels, category totals, and scales highlights monotonically while excluding headings and References', async () => {
  const {
    buildTurnitinPdfFileName,
    clearTurnitinHighlightsInHtml,
    countTurnitinHighlightedWords,
    formatTurnitinSourcePercent,
    formatTurnitinTimestamp,
    generateTurnitinSubmissionId,
    parseTurnitinSourcePercentInput,
    scaleTurnitinHighlightsToPercent,
    syncTurnitinSourcesToBreakdown,
  } = await import('./turnitinEngine');
  const { createInitialTurnitinState } = await import('../data/sampleTurnitinDocument');

  // 1. Authentic trn:oid:::XXXXX:XXXXXXXX format
  for (let i = 0; i < 15; i++) {
    assert.match(generateTurnitinSubmissionId(), /^trn:oid:::\d{5}:\d{8}$/);
  }
  assert.equal(generateTurnitinSubmissionId(() => 0), 'trn:oid:::10000:10000000');

  // 2. Timestamp format
  const sampleDate = new Date(2025, 3, 28, 10, 30, 0);
  const ts = formatTurnitinTimestamp(sampleDate);
  assert.match(ts, /^Apr 28, 2025, 10:30 AM GMT/);

  // 3. <1% formatting & parsing
  assert.equal(formatTurnitinSourcePercent(0), '0%');
  assert.equal(formatTurnitinSourcePercent(0.5), '<1%');
  assert.equal(formatTurnitinSourcePercent(8), '8%');
  assert.equal(parseTurnitinSourcePercentInput('<1%'), 0.5);
  assert.equal(parseTurnitinSourcePercentInput('12%'), 12);

  // 4. Category breakdown calculation
  const breakdown = syncTurnitinSourcesToBreakdown([
    { id: '1', rank: 1, category: 'Internet', name: 'pphouse.org', similarityPercent: 8 },
    { id: '2', rank: 2, category: 'Publication', name: 'Antony et al.', similarityPercent: 2 },
    { id: '3', rank: 3, category: 'Submitted works', name: 'Oral Roberts University', similarityPercent: 0.5 },
  ]);
  assert.equal(breakdown.internetPercent, 8);
  assert.equal(breakdown.publicationsPercent, 2);
  assert.equal(breakdown.submittedWorksPercent, 1);
  assert.equal(breakdown.overallSimilarityPercent, 11);

  assert.equal(buildTurnitinPdfFileName('Rewive Paper.docx', 'trn:oid:::30493:93248577'), 'turnitin_report_Rewive_Paper.pdf');

  // 5. Separate body highlight palette vs Page 3 source pill palette & crisp trailing boundaries
  const { getTurnitinBodyHighlightMeta, getTurnitinColorMeta } = await import('./turnitinEngine');
  assert.equal(getTurnitinColorMeta(1).pillHex, '#cb1476');
  assert.equal(getTurnitinBodyHighlightMeta(1).pillHex, '#c93135');
  assert.equal(getTurnitinBodyHighlightMeta(1).highlightBgHex, '#f0d4d6');
  assert.equal(getTurnitinBodyHighlightMeta(2).pillHex, '#2974b5');
  assert.equal(getTurnitinBodyHighlightMeta(2).highlightBgHex, '#cfe1f2');
  assert.equal(getTurnitinBodyHighlightMeta(3).pillHex, '#2c8a43');
  assert.equal(getTurnitinBodyHighlightMeta(3).highlightBgHex, '#cfe6d2');
  assert.equal(getTurnitinBodyHighlightMeta(4).pillHex, '#96349e');
  assert.equal(getTurnitinBodyHighlightMeta(4).highlightBgHex, '#ebd7ef');

  // 6. Monotonic scaling across 0% -> 5% -> 25% -> 60% -> 10% -> 0%
  const initial = createInitialTurnitinState();
  const basePages = initial.docPages;
  const sources = initial.sources;

  const t0 = scaleTurnitinHighlightsToPercent(basePages, 0, sources);
  const t5 = scaleTurnitinHighlightsToPercent(basePages, 5, sources);
  const t25 = scaleTurnitinHighlightsToPercent(basePages, 25, sources);
  const t60 = scaleTurnitinHighlightsToPercent(basePages, 60, sources);
  const t10Down = scaleTurnitinHighlightsToPercent(t60.pages, 10, sources);
  const t0Down = scaleTurnitinHighlightsToPercent(t10Down.pages, 0, sources);

  assert.equal(countTurnitinHighlightedWords(t0.pages), 0);
  assert.ok(t5.highlightedWords > 0);
  assert.ok(t25.highlightedWords > t5.highlightedWords);
  assert.ok(t60.highlightedWords > t25.highlightedWords);
  assert.ok(t10Down.highlightedWords < t60.highlightedWords);
  assert.ok(t10Down.highlightedWords > t5.highlightedWords);
  assert.equal(countTurnitinHighlightedWords(t0Down.pages), 0);

  // 7. Strict exclusion of headings and References/Bibliography even at 60%, and crisp span edges
  const joined60 = t60.pages.map((p) => p.html).join('\n');
  assert.ok(joined60.includes('turnitin-gutter-pill'));
  assert.equal(/\s<\/span>/.test(joined60), false, 'Turnitin highlight spans must end cleanly on last word without trailing space');
  assert.equal(/<(h[1-6])\b[^>]*>(?:(?!<\/\1>)[\s\S])*?data-turnitin-hl="true"/i.test(joined60), false);

  const cleared = clearTurnitinHighlightsInHtml(joined60);
  assert.equal(cleared.includes('data-turnitin-hl'), false);
  assert.equal(cleared.includes('turnitin-gutter-anchor'), false);
  assert.equal(cleared.includes('turnitin-hl-head'), false);
  assert.ok(joined60.includes('class="turnitin-hl-head"'));
});

test('DrillBit and Turnitin share identical exclusion rules for author blocks, placeholders, proposal notices, and References', async () => {
  const {
    isAuthorOrAffiliationMetadataText,
    isNonHighlightableParagraph,
    isReferenceSectionBoundaryText,
    isStandaloneReferenceEntryText,
  } = await import('./highlightEngine');
  const { scalePlagiarismHighlightsToPercent } = await import('./highlightScaler');
  const { clearTurnitinHighlightsInHtml, scaleTurnitinHighlightsToPercent } = await import(
    './turnitinEngine'
  );
  const { extractEligibleParagraphsFromPages } = await import('./plagiarismMatcher');

  const screenshotAuthorBlock1 =
    'Student Author Student Author Student Author [Department / Branch Name] [Department / Branch Name] [Department / Branch Name] [Institution Name] [Institution Name] [Institution Name] [City, State, India] [City, State, India] [City, State, India] [Email Address] [Email Address] [Email Address]';
  const screenshotAuthorBlock2 =
    'Student Author Faculty Guide [Department / Branch Name] [Department / Branch Name] [Institution Name] [Institution Name] [City, State, India] [City, State, India] [Email Address] [Email Address]';
  const screenshotProposalNote =
    'Research proposal; experimental results have not yet been generated.';
  const realAffiliation =
    'Dr. R. K. Verma, S. Nair — Department of Agricultural Systems Engineering, Centre for Water Resource Informatics';
  const normalBodyProse =
    'Previous research conducted at the university department examined soil moisture retention across twelve continuous growing weeks using calibrated capacitance sensors. Experimental validation confirmed that adaptive root-zone scheduling significantly reduces cumulative groundwater extraction without compromising vegetative biomass yield.';

  assert.equal(isAuthorOrAffiliationMetadataText(screenshotAuthorBlock1), true);
  assert.equal(isAuthorOrAffiliationMetadataText(screenshotAuthorBlock2), true);
  assert.equal(isAuthorOrAffiliationMetadataText(screenshotProposalNote), true);
  assert.equal(isAuthorOrAffiliationMetadataText(realAffiliation), true);
  assert.equal(isAuthorOrAffiliationMetadataText('Contact: scholar@university.edu.in'), true);
  assert.equal(isAuthorOrAffiliationMetadataText(normalBodyProse), false);

  assert.equal(isReferenceSectionBoundaryText('References'), true);
  assert.equal(isReferenceSectionBoundaryText('References (IEEE)'), true);
  assert.equal(isReferenceSectionBoundaryText('Reference: Abebe, T., & Bekele, G. (2021).'), true);
  assert.equal(isStandaloneReferenceEntryText('https://doi.org/10.1016/j.jhydrol.2024.130915'), true);

  assert.equal(isNonHighlightableParagraph(screenshotAuthorBlock1), true);
  assert.equal(isNonHighlightableParagraph(screenshotProposalNote), true);
  assert.equal(isNonHighlightableParagraph(normalBodyProse), false);

  const testPages = [
    {
      id: 'pg-test-1',
      html: [
        '<h2 class="doc-h2">Lakshmi Syeda Sufiya Mansoor Deeksha S L</h2>',
        `<p class="doc-p">${screenshotAuthorBlock1}</p>`,
        '<h2 class="doc-h2">Sneha R S Anil Kumar</h2>',
        `<p class="doc-p">${screenshotAuthorBlock2}</p>`,
        `<p class="doc-p">${screenshotProposalNote}</p>`,
        '<h2 class="doc-h2">1. Introduction</h2>',
        `<p class="doc-p">${normalBodyProse}</p>`,
        '<h2 class="doc-h2">References</h2>',
        '<p class="doc-p">[1] Allen, R. G., Pereira, L. S., Raes, D., &amp; Smith, M. (2021). Crop evapotranspiration guidelines. Agricultural Water Management, 248, 106782.</p>',
        '<p class="doc-p">Continuation bibliography entry that must never be highlighted under any similarity percentage setting in either tool.</p>',
      ].join('\n'),
    },
  ];

  // Both extractEligibleParagraphsFromPages and BOTH scalers at 100% must agree identically:
  const eligible = extractEligibleParagraphsFromPages(testPages);
  assert.equal(eligible.length, 1);
  assert.ok(eligible[0].text.includes('soil moisture retention'));

  const drillbit100 = scalePlagiarismHighlightsToPercent(testPages, 100, [
    { id: '1', similarityPercent: 10, matchedDomain: 'ieee.org', location: 'Page 3', sourceType: 'Publication' },
    { id: '2', similarityPercent: 5, matchedDomain: 'springer.com', location: 'Page 3', sourceType: 'Internet' },
  ]);
  const turnitin100 = scaleTurnitinHighlightsToPercent(testPages, 100, [
    { id: '1', rank: 1, category: 'Publication', name: 'ieee.org', similarityPercent: 10 },
    { id: '2', rank: 2, category: 'Internet', name: 'springer.com', similarityPercent: 5 },
  ]);

  // Exact same eligible word count between DrillBit and Turnitin
  assert.equal(turnitin100.totalEligibleWords, drillbit100.totalEligibleWords);

  // Neither DrillBit nor Turnitin highlights ANY author block, proposal notice, heading, or reference line even at 100%
  for (const [label, html, attr] of [
    ['DrillBit', drillbit100.pages[0].html, 'data-highlight-span="true"'],
    ['Turnitin', turnitin100.pages[0].html, 'data-turnitin-hl="true"'],
  ] as const) {
    assert.equal(html.includes(attr), true, `${label} must highlight real body prose`);
    const beforeIntro = html.split(/1\. Introduction/i)[0] || '';
    const afterRefs = html.split(/References<\/h2>/i)[1] || '';
    assert.equal(beforeIntro.includes(attr), false, `${label} must never highlight author/placeholder/proposal block`);
    assert.equal(afterRefs.includes(attr), false, `${label} must never highlight References section`);
  }

  // Turnitin markup keeps badge attached to first word and clears cleanly
  const clearedTurnitin = clearTurnitinHighlightsInHtml(turnitin100.pages[0].html);
  assert.equal(clearedTurnitin.includes('turnitin-hl-head'), false);
  assert.equal(clearedTurnitin.includes('data-turnitin-hl'), false);
  assert.ok(clearedTurnitin.includes('Student Author'));
  assert.ok(clearedTurnitin.includes('soil moisture retention'));
});

test('turnitinAiEngine scales cyan & purple highlights monotonically, handles <20% masking, excludes headings/References, and preserves sanitizer attributes', async () => {
  const {
    buildTurnitinAiPdfFileName,
    clearTurnitinAiHighlightsInHtml,
    computeOverallTurnitinAiPercent,
    countTurnitinAiDocumentMetrics,
    countTurnitinAiHighlightedWords,
    isTurnitinAiMaskedBelowTwenty,
    scaleTurnitinAiHighlightsToPercent,
  } = await import('./turnitinAiEngine');
  const { sanitizeDocHtml } = await import('./docPageEditor');
  const { createInitialTurnitinAiState } = await import('../data/sampleTurnitinAiDocument');

  assert.equal(
    buildTurnitinAiPdfFileName('Thesis_DNA.pdf', 'trn:oid:::30110:134859187'),
    'turnitin_ai_report_Thesis_DNA.pdf'
  );
  assert.equal(computeOverallTurnitinAiPercent(89, 0), 89);
  assert.equal(computeOverallTurnitinAiPercent(65, 50), 100);

  // <20% masking helper
  assert.equal(
    isTurnitinAiMaskedBelowTwenty({
      aiOnlyPercent: 12,
      aiOnlyGroupCount: 0,
      aiParaphrasedPercent: 3,
      aiParaphrasedGroupCount: 0,
      maskBelowTwenty: true,
    }),
    true
  );
  assert.equal(
    isTurnitinAiMaskedBelowTwenty({
      aiOnlyPercent: 12,
      aiOnlyGroupCount: 0,
      aiParaphrasedPercent: 8,
      aiParaphrasedGroupCount: 0,
      maskBelowTwenty: true,
    }),
    false
  );
  assert.equal(
    isTurnitinAiMaskedBelowTwenty({
      aiOnlyPercent: 12,
      aiOnlyGroupCount: 0,
      aiParaphrasedPercent: 0,
      aiParaphrasedGroupCount: 0,
      maskBelowTwenty: false,
    }),
    false
  );

  const initial = createInitialTurnitinAiState();
  const basePages = initial.docPages;
  const metrics = countTurnitinAiDocumentMetrics(basePages, 2);
  assert.ok(metrics.totalPages >= 3);
  assert.ok(metrics.totalWords > 200);
  assert.ok(metrics.totalCharacters > 1000);

  // Scaling 0% -> 15% (masked vs unmasked) -> 50%+20% -> 89%+0%
  const zero = scaleTurnitinAiHighlightsToPercent(basePages, 0, 0, true);
  assert.equal(countTurnitinAiHighlightedWords(zero.pages).totalHighlightedWords, 0);

  const masked15 = scaleTurnitinAiHighlightsToPercent(basePages, 15, 0, true);
  assert.equal(countTurnitinAiHighlightedWords(masked15.pages).totalHighlightedWords, 0);

  const unmasked15 = scaleTurnitinAiHighlightsToPercent(basePages, 15, 0, false);
  const unmasked15Counts = countTurnitinAiHighlightedWords(unmasked15.pages);
  assert.ok(unmasked15Counts.aiOnlyWords > 0);
  assert.equal(unmasked15Counts.aiParaphrasedWords, 0);

  const mixed = scaleTurnitinAiHighlightsToPercent(basePages, 40, 25, true);
  const mixedCounts = countTurnitinAiHighlightedWords(mixed.pages);
  assert.ok(mixedCounts.aiOnlyWords > unmasked15Counts.aiOnlyWords);
  assert.ok(mixedCounts.aiParaphrasedWords > 0);

  const joinedMixed = mixed.pages.map((p) => p.html).join('\n');
  assert.ok(joinedMixed.includes('turnitin-ai-cyan'));
  assert.ok(joinedMixed.includes('turnitin-ai-purple'));
  // Zero plagiarism badges/stems in Turnitin AI
  assert.equal(joinedMixed.includes('turnitin-gutter-anchor'), false);
  assert.equal(joinedMixed.includes('source-sup'), false);
  // Headings & References strictly excluded
  assert.equal(/<(h[1-6])\b[^>]*>(?:(?!<\/\1>)[\s\S])*?data-trn-ai-hl/i.test(joinedMixed), false);
  const refSection = joinedMixed.split(/References/i)[1] || '';
  assert.equal(refSection.includes('data-trn-ai-hl'), false);

  // Sanitizer keeps data-trn-ai-hl intact
  const sanitized = sanitizeDocHtml(joinedMixed);
  assert.ok(sanitized.includes('data-trn-ai-hl="ai-only"'));
  assert.ok(sanitized.includes('data-trn-ai-hl="ai-paraphrased"'));

  const cleared = clearTurnitinAiHighlightsInHtml(joinedMixed);
  assert.equal(cleared.includes('data-trn-ai-hl'), false);
});

test('Turnitin AI shares DrillBit AI exclusion rules, stylometric scoring, and real AI classification application', async () => {
  const {
    applyRealAiClassificationToTurnitinPages,
    extractTurnitinAiEligibleSentences,
    scaleTurnitinAiHighlightsToPercent,
  } = await import('./turnitinAiEngine');
  const { autoDetectAiHighlightsOnPages } = await import('./aiReportEngine');

  const mixedPages = [
    {
      id: 'p-parity',
      html: [
        '<h2 class="doc-h1" style="text-align: center;">SOIL MOISTURE SENSOR STUDY</h2>',
        '<p class="doc-p" style="text-align: center;"><strong>Lakshmi Syeda Sufiya Mansoor Deeksha S L</strong></p>',
        '<p class="doc-p">Student Author Faculty Guide [Department / Branch Name] [Institution Name] [City, State, India] [Email Address]</p>',
        '<p class="doc-p"><em>Dr. R. K. Verma, Department of Electronics, Bengaluru, India, author@university.edu.in</em></p>',
        '<p class="doc-p">Research proposal; experimental results have not yet been generated.</p>',
        '<p class="doc-p"><strong>Keywords:</strong> moisture, IoT, irrigation</p>',
        '<h3 class="doc-h2">1. Introduction</h3>',
        '<p class="doc-p">Furthermore, it is important to note that this comprehensive analysis plays a pivotal role in modern precision agriculture. Consequently, utilizing a robust and scalable framework facilitates sustainable water management and underscores the paradigm shift across contemporary ecosystems.</p>',
        '<p class="doc-p">Our bench rig logged 14.2 mV drift at 28 C using two capacitive probes buried 12 cm inside sandy clay plots on Tuesday morning. We recalibrated the ADC offset after rain flooded trench B and broke one connector cable.</p>',
        '<p class="doc-p">Reference: Smith, J. (2022). Sensor Calibration in Field Plots. IEEE Sensors Journal, 18(4), 102–115.</p>',
        '<p class="doc-p">Trailing bibliography entry that must never be highlighted under any rule.</p>',
      ].join('\n'),
    },
  ];

  // Both DrillBit AI and Turnitin AI must exclude identical metadata & inline Reference: boundary blocks
  const drillbitAi = autoDetectAiHighlightsOnPages(mixedPages, 100);
  const turnitinAi = scaleTurnitinAiHighlightsToPercent(mixedPages, 100, 0, false);

  for (const [label, html, attr] of [
    ['DrillBit AI', drillbitAi.pages[0].html, 'data-ai-highlight="true"'],
    ['Turnitin AI', turnitinAi.pages[0].html, 'data-trn-ai-hl='],
  ] as const) {
    assert.equal(html.includes(attr), true, `${label} must highlight eligible body prose`);
    const beforeIntro = html.split(/1\. Introduction/i)[0] || '';
    const afterRef = html.split(/Reference:/i)[1] || '';
    assert.equal(beforeIntro.includes(attr), false, `${label} must exclude author, placeholder, email, italic byline, proposal notice, and keywords`);
    assert.equal(afterRef.includes(attr), false, `${label} must exclude inline Reference: and trailing entries`);
  }

  // At ~45%, Turnitin AI should prioritize high-AI-likelihood prose over concrete lab-measurement prose (DrillBit AI scoring)
  const partialTurnitin = scaleTurnitinAiHighlightsToPercent(mixedPages, 45, 0, false);
  assert.ok(
    partialTurnitin.pages[0].html.includes('plays a pivotal role') &&
      partialTurnitin.pages[0].html.includes('data-trn-ai-hl="ai-only"'),
    'Turnitin AI must prioritize AI-style sentences using DrillBit AI scoring'
  );
  const labIdx = partialTurnitin.pages[0].html.indexOf('Our bench rig logged');
  assert.ok(labIdx > 0);
  const labSegment = partialTurnitin.pages[0].html.slice(labIdx);
  assert.equal(labSegment.includes('data-trn-ai-hl='), false, 'Concrete lab prose should remain unhighlighted when AI-style prose fills the quota');

  // Eligible sentence extraction excludes every metadata/heading/reference block
  const extracted = extractTurnitinAiEligibleSentences(mixedPages);
  assert.equal(extracted.sentences.length, 4);
  const joinedExtracted = extracted.sentences.map((s) => s.text).join(' ');
  assert.equal(joinedExtracted.includes('Student Author'), false);
  assert.equal(joinedExtracted.includes('[Department / Branch Name]'), false);
  assert.equal(joinedExtracted.includes('experimental results have not yet been generated'), false);
  assert.equal(joinedExtracted.includes('author@university.edu.in'), false);
  assert.equal(joinedExtracted.includes('Sensor Calibration in Field Plots'), false);
  assert.equal(joinedExtracted.includes('Trailing bibliography entry'), false);

  // Applying real AI sentence classifications updates highlights, percentages, and <20% masking accurately
  const results = [
    { id: extracted.sentences[0].id, label: 'ai-only' as const, aiConfidence: 92 },
    { id: extracted.sentences[1].id, label: 'ai-paraphrased' as const, aiConfidence: 84 },
    { id: extracted.sentences[2].id, label: 'human' as const, aiConfidence: 12 },
    { id: extracted.sentences[3].id, label: 'human' as const, aiConfidence: 8 },
  ];
  const applied = applyRealAiClassificationToTurnitinPages(
    mixedPages,
    extracted.sentences,
    results,
    extracted.totalEligibleWords,
    true
  );
  assert.ok(applied.aiOnlyPercent > 0);
  assert.ok(applied.aiParaphrasedPercent > 0);
  assert.ok(applied.overallAiPercent >= 20);
  assert.equal(applied.aiOnlyGroupCount, 1);
  assert.equal(applied.aiParaphrasedGroupCount, 1);
  assert.ok(applied.pages[0].html.includes('data-trn-ai-hl="ai-only"'));
  assert.ok(applied.pages[0].html.includes('data-trn-ai-hl="ai-paraphrased"'));
  assert.equal(applied.pages[0].html.split(/1\. Introduction/i)[0].includes('data-trn-ai-hl='), false);

  // <20% masking suppresses body highlights while keeping exact real score percentages
  const lowResults = [
    { id: extracted.sentences[0].id, label: 'ai-only' as const, aiConfidence: 70 },
    { id: extracted.sentences[1].id, label: 'human' as const, aiConfidence: 10 },
    { id: extracted.sentences[2].id, label: 'human' as const, aiConfidence: 5 },
    { id: extracted.sentences[3].id, label: 'human' as const, aiConfidence: 5 },
  ];
  // Use a larger denominator to simulate ~15% overall score
  const maskedLow = applyRealAiClassificationToTurnitinPages(
    mixedPages,
    extracted.sentences,
    lowResults,
    extracted.totalEligibleWords * 2,
    true
  );
  assert.ok(maskedLow.overallAiPercent > 0 && maskedLow.overallAiPercent < 20);
  assert.equal(maskedLow.aiOnlyGroupCount, 0);
  assert.equal(maskedLow.pages[0].html.includes('data-trn-ai-hl='), false);

  const unmaskedLow = applyRealAiClassificationToTurnitinPages(
    mixedPages,
    extracted.sentences,
    lowResults,
    extracted.totalEligibleWords * 2,
    false
  );
  assert.equal(unmaskedLow.aiOnlyGroupCount, 1);
  assert.equal(unmaskedLow.pages[0].html.includes('data-trn-ai-hl="ai-only"'), true);
});

test('similarity, AI-generated, and AI-paraphrased percentages distribute evenly by word count across all pages and sections', async () => {
  const {
    countAiHighlightedWords,
    countPlagiarismHighlightedWords,
    scaleAiHighlightsToPercent,
    scalePlagiarismHighlightsToPercent,
  } = await import('./highlightScaler');
  const { autoDetectAiHighlightsOnPages, computeAiPercentageFromPages } = await import(
    './aiReportEngine'
  );
  const { countTurnitinHighlightedWords, scaleTurnitinHighlightsToPercent } = await import(
    './turnitinEngine'
  );
  const { countTurnitinAiHighlightedWords, scaleTurnitinAiHighlightsToPercent } = await import(
    './turnitinAiEngine'
  );
  const { allocateWordQuotasByBucket } = await import('./highlightDistribution');

  // 1. Hamilton word-count quota apportionment sums exactly and distributes remainder evenly
  const evenQuotas = allocateWordQuotasByBucket([250, 250, 250, 250, 250, 250], 180);
  assert.deepEqual(evenQuotas, [30, 30, 30, 30, 30, 30]);
  const mixedQuotas = allocateWordQuotasByBucket([400, 200, 100, 300], 120);
  assert.deepEqual(mixedQuotas, [48, 24, 12, 36]);
  const smallRemQuotas = allocateWordQuotasByBucket([100, 100, 100, 100, 100, 100], 2);
  assert.equal(smallRemQuotas.reduce((s, q) => s + q, 0), 2);
  assert.equal(smallRemQuotas.filter((q) => q > 0).length, 2);

  // Build a realistic 6-page document (~240 words per page, plus headings and Page 7 References).
  // Deliberately bias Page 1 with heavy AI buzzwords & excerpt matches to prove later pages still get ~12%.
  const pageSections = [
    {
      heading: '1. Introduction',
      s1: 'Furthermore, moreover, additionally, it is important to note that this comprehensive framework plays a vital role in sustainable precision agriculture across diverse basins.',
      s2: 'Consequently, utilizing robust ecological monitoring methods provides essential insights for long-term environmental sustainability and microbial activity regulation in regional farms.',
      s3: 'Therefore, this study exhibits significant correlation between adaptive watershed stewardship and improved productivity metrics across multiple seasonal cropping cycles worldwide.',
    },
    {
      heading: '2. Literature Review',
      s1: 'Previous regional surveys tracked groundwater elevation shifts across fourteen rural monitoring stations between spring planting and late autumn harvest intervals.',
      s2: 'Field teams compared surface canal discharge logs against satellite thermal imagery collected by public meteorological archives over five consecutive dry years.',
      s3: 'Agronomy reports published by local extension offices documented steady adoption of lined distribution channels across smallholder vegetable cooperatives in valley zones.',
    },
    {
      heading: '3. Methodology',
      s1: 'Each experimental block measured forty meters by twenty meters and contained three replicate soil sampling trenches spaced uniformly along drainage contours.',
      s2: 'Technicians gathered composite topsoil cores at fifteen centimeter increments using stainless augers before sealing samples inside labeled polyethylene storage bags.',
      s3: 'Laboratory analysts recorded electrical conductivity, moisture fraction, bulk density, and organic carbon values using calibrated bench instruments under ambient room conditions.',
    },
    {
      heading: '4. Results and Field Observations',
      s1: 'Measured root-zone moisture remained steadier inside mulched rows compared against exposed control furrows following successive afternoon heat waves in mid-summer.',
      s2: 'Subsurface drainage outflow declined noticeably after operators staggered pumping schedules during morning hours when surface evaporation rates remained relatively modest.',
      s3: 'Weekly canopy height logs revealed balanced vegetative growth across border plots receiving modest supplemental watering tailored to measured tensiometer thresholds.',
    },
    {
      heading: '5. Discussion',
      s1: 'Differences in silt clay composition explained why western parcels drained slowly after intense storms while eastern sandy strips required shorter intervals.',
      s2: 'Comparing manual gravimetric checks with automated sensor traces highlighted occasional probe drift near saline patches following heavy fertilizer banding operations.',
      s3: 'Operational feedback from farm technicians underscored the practical value of plain-language scheduling charts paired with simple weekly maintenance checklists on site.',
    },
    {
      heading: '6. Conclusion and Future Work',
      s1: 'Multi-season field evidence confirms that coordinated monitoring routines help farming communities conserve shared aquifer reserves without sacrificing dependable harvest stability.',
      s2: 'Upcoming trials will evaluate low-cost solar power enclosures, alternative biodegradable mulches, and farmer training workshops across neighboring highland irrigation districts.',
      s3: 'Long-term collaboration among university researchers, municipal water boards, and local growers remains central to scaling practical conservation habits across rural regions.',
    },
  ];

  // Repeat each section's prose so each page has ~240 words (~1440 total eligible words; ~29 words/page at 12%)
  const sixPages = pageSections.map((sec, idx) => ({
    id: `dist-p${idx + 1}`,
    html: [
      `<h2 class="doc-h2">${sec.heading}</h2>`,
      `<p class="doc-p">${sec.s1} ${sec.s2} ${sec.s3}</p>`,
      `<p class="doc-p">${sec.s1} ${sec.s2} ${sec.s3}</p>`,
      `<p class="doc-p">${sec.s1} ${sec.s2} ${sec.s3}</p>`,
      `<p class="doc-p">${sec.s1} ${sec.s2} ${sec.s3}</p>`,
    ].join('\n'),
  }));
  const fullDocPages = [
    ...sixPages,
    {
      id: 'dist-refs',
      html: [
        '<h2 class="doc-h2">References</h2>',
        '<p class="doc-p">[1] Allen, R. G., &amp; Smith, M. (2021). Irrigation water scheduling across basins. Hydrology Press.</p>',
      ].join('\n'),
    },
  ];

  const drillbitSources = [
    {
      id: 's1',
      similarityPercent: 6,
      matchedDomain: 'sciencedirect.com',
      location: 'Page 3',
      sourceType: 'Publication',
      matchedExcerpt: pageSections[0].s1,
    },
    {
      id: 's2',
      similarityPercent: 6,
      matchedDomain: 'springer.com',
      location: 'Page 3',
      sourceType: 'Publication',
      matchedExcerpt: pageSections[0].s2,
    },
  ];
  const turnitinSources = [
    {
      id: 't1',
      rank: 1,
      category: 'Publication' as const,
      name: 'sciencedirect.com',
      similarityPercent: 6,
      matchedExcerpt: pageSections[0].s1,
    },
    {
      id: 't2',
      rank: 2,
      category: 'Internet' as const,
      name: 'springer.com',
      similarityPercent: 6,
      matchedExcerpt: pageSections[0].s2,
    },
  ];

  // 2. DrillBit Plagiarism at 12%: EVERY page (1..6) gets highlights & total matches ~12%
  const dbPlag12 = scalePlagiarismHighlightsToPercent(fullDocPages, 12, drillbitSources);
  const dbPlagCounts = dbPlag12.pages.slice(0, 6).map((p) => countPlagiarismHighlightedWords([p]));
  assert.ok(
    dbPlagCounts.every((c) => c > 0),
    `Expected DrillBit Plagiarism highlights on all 6 pages, got ${JSON.stringify(dbPlagCounts)}`
  );
  const dbPlagPct = (countPlagiarismHighlightedWords(dbPlag12.pages) / dbPlag12.totalEligibleWords) * 100;
  assert.ok(Math.abs(dbPlagPct - 12) <= 0.5, `Expected ~12% DrillBit Plagiarism, got ${dbPlagPct.toFixed(2)}%`);
  assert.equal(dbPlag12.pages[6].html.includes('data-highlight-span'), false);

  // 3. Turnitin Plagiarism at 12%: EVERY page (1..6) gets highlights & total matches ~12%
  const trnPlag12 = scaleTurnitinHighlightsToPercent(fullDocPages, 12, turnitinSources);
  const trnPlagCounts = trnPlag12.pages.slice(0, 6).map((p) => countTurnitinHighlightedWords([p]));
  assert.ok(
    trnPlagCounts.every((c) => c > 0),
    `Expected Turnitin Plagiarism highlights on all 6 pages, got ${JSON.stringify(trnPlagCounts)}`
  );
  const trnPlagPct = (countTurnitinHighlightedWords(trnPlag12.pages) / trnPlag12.totalEligibleWords) * 100;
  assert.ok(Math.abs(trnPlagPct - 12) <= 0.5, `Expected ~12% Turnitin Plagiarism, got ${trnPlagPct.toFixed(2)}%`);
  assert.equal(trnPlag12.pages[6].html.includes('data-turnitin-hl'), false);

  // 4. DrillBit AI word scaler at 12%: EVERY page (1..6) gets cyan highlights & total matches ~12%
  const dbAi12 = scaleAiHighlightsToPercent(fullDocPages, 12);
  const dbAiCounts = dbAi12.pages.slice(0, 6).map((p) => countAiHighlightedWords([p]));
  assert.ok(
    dbAiCounts.every((c) => c > 0),
    `Expected DrillBit AI highlights on all 6 pages, got ${JSON.stringify(dbAiCounts)}`
  );
  const dbAiPct = (countAiHighlightedWords(dbAi12.pages) / dbAi12.totalEligibleWords) * 100;
  assert.ok(Math.abs(dbAiPct - 12) <= 0.5, `Expected ~12% DrillBit AI, got ${dbAiPct.toFixed(2)}%`);
  assert.equal(dbAi12.pages[6].html.includes('data-ai-highlight'), false);

  // 5. DrillBit AI auto-detect at 12%: using DrillBit AI's sentence-per-line format, EVERY page (1..6) gets highlights
  const aiLinePages = pageSections.map((sec, idx) => ({
    id: `dist-ai-p${idx + 1}`,
    html: [
      `<h2 class="doc-h2">${sec.heading}</h2>`,
      `<p class="ai-doc-line">${sec.s1}</p>`,
      `<p class="ai-doc-line">${sec.s2}</p>`,
      `<p class="ai-doc-line">${sec.s3}</p>`,
      `<p class="ai-doc-line">${sec.s1}</p>`,
      `<p class="ai-doc-line">${sec.s2}</p>`,
      `<p class="ai-doc-line">${sec.s3}</p>`,
      `<p class="ai-doc-line">${sec.s1}</p>`,
      `<p class="ai-doc-line">${sec.s2}</p>`,
      `<p class="ai-doc-line">${sec.s3}</p>`,
    ].join('\n'),
  }));
  const aiFullPages = [
    ...aiLinePages,
    fullDocPages[6],
  ];
  const dbAuto12 = autoDetectAiHighlightsOnPages(aiFullPages, 12);
  const dbAutoCounts = dbAuto12.pages.slice(0, 6).map((p) => countAiHighlightedWords([p]));
  assert.ok(
    dbAutoCounts.every((c) => c > 0),
    `Expected DrillBit AI auto-detect highlights on all 6 pages, got ${JSON.stringify(dbAutoCounts)}`
  );
  const dbAutoPct = computeAiPercentageFromPages(dbAuto12.pages);
  assert.ok(Math.abs(dbAutoPct - 12) <= 2.5, `Expected ~12% auto-detected AI, got ${dbAutoPct.toFixed(2)}%`);
  assert.equal(dbAuto12.pages[6].html.includes('data-ai-highlight'), false);

  // 6. Turnitin AI at 12% AI-generated + 12% AI-paraphrased: BOTH cyan and purple hit ALL 6 pages!
  const trnAiMixed = scaleTurnitinAiHighlightsToPercent(fullDocPages, 12, 12, false);
  const cyanCounts = trnAiMixed.pages.slice(0, 6).map((p) => countTurnitinAiHighlightedWords([p]).aiOnlyWords);
  const purpleCounts = trnAiMixed.pages.slice(0, 6).map((p) => countTurnitinAiHighlightedWords([p]).aiParaphrasedWords);
  assert.ok(
    cyanCounts.every((c) => c > 0),
    `Expected cyan AI-generated highlights on all 6 pages, got ${JSON.stringify(cyanCounts)}`
  );
  assert.ok(
    purpleCounts.every((c) => c > 0),
    `Expected purple AI-paraphrased highlights on all 6 pages, got ${JSON.stringify(purpleCounts)}`
  );
  const trnAiWords = countTurnitinAiHighlightedWords(trnAiMixed.pages);
  const actualCyanPct = (trnAiWords.aiOnlyWords / trnAiMixed.totalEligibleWords) * 100;
  const actualPurplePct = (trnAiWords.aiParaphrasedWords / trnAiMixed.totalEligibleWords) * 100;
  assert.ok(Math.abs(actualCyanPct - 12) <= 2.5, `Expected ~12% cyan AI-generated, got ${actualCyanPct.toFixed(2)}%`);
  assert.ok(Math.abs(actualPurplePct - 12) <= 2.5, `Expected ~12% purple AI-paraphrased, got ${actualPurplePct.toFixed(2)}%`);
  assert.equal(trnAiMixed.pages[6].html.includes('data-trn-ai-hl'), false);
});

test('computePdfPageLayout preserves orientation & full width on tall sheets, and parsers detect landscape input documents', async () => {
  const {
    computePdfPageLayout,
    A4_WIDTH_MM,
    A4_HEIGHT_MM,
    LETTER_WIDTH_MM,
    LETTER_HEIGHT_MM,
  } = await import('./pdfExport');
  const { parsePdfArrayBuffer } = await import('./pdfParser');
  const JSZipModule = await import('jszip');
  const JSZipCtor = JSZipModule.default;

  // Exact A4 portrait
  const a4Portrait = computePdfPageLayout(794, 1123, A4_WIDTH_MM, A4_HEIGHT_MM);
  assert.equal(a4Portrait.orientation, 'portrait');
  assert.equal(a4Portrait.pageWidthMm, 210);
  assert.equal(a4Portrait.pageHeightMm, 297);
  assert.equal(a4Portrait.placement.x, 0);
  assert.equal(a4Portrait.placement.widthMm, 210);

  // Exact US Letter portrait
  const letterPortrait = computePdfPageLayout(816, 1056, LETTER_WIDTH_MM, LETTER_HEIGHT_MM);
  assert.equal(letterPortrait.orientation, 'portrait');
  assert.equal(letterPortrait.pageWidthMm, 215.9);
  assert.equal(letterPortrait.pageHeightMm, 279.4);
  assert.equal(letterPortrait.placement.x, 0);

  // Tall overflowing body page (like DrillBit AI pages 2-4): NEVER shrinks width horizontally
  const tallA4 = computePdfPageLayout(794, 1212, A4_WIDTH_MM, A4_HEIGHT_MM);
  assert.equal(tallA4.orientation, 'portrait');
  assert.equal(tallA4.pageWidthMm, 210);
  assert.equal(tallA4.placement.x, 0);
  assert.equal(tallA4.placement.widthMm, 210);
  assert.ok(tallA4.pageHeightMm > 318 && tallA4.pageHeightMm < 323);
  assert.equal(tallA4.placement.heightMm, tallA4.pageHeightMm);

  // Landscape A4 sheet stays landscape at exact full 297x210mm
  const a4Landscape = computePdfPageLayout(1123, 794, A4_WIDTH_MM, A4_HEIGHT_MM);
  assert.equal(a4Landscape.orientation, 'landscape');
  assert.equal(a4Landscape.pageWidthMm, 297);
  assert.equal(a4Landscape.pageHeightMm, 210);
  assert.equal(a4Landscape.placement.widthMm, 297);
  assert.equal(a4Landscape.placement.heightMm, 210);

  // Landscape US Letter sheet stays landscape at exact full 279.4x215.9mm
  const letterLandscape = computePdfPageLayout(1056, 816, LETTER_WIDTH_MM, LETTER_HEIGHT_MM);
  assert.equal(letterLandscape.orientation, 'landscape');
  assert.equal(letterLandscape.pageWidthMm, 279.4);
  assert.equal(letterLandscape.pageHeightMm, 215.9);

  // DOCX landscape detection via w:orient="landscape"
  const zip = new JSZipCtor();
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
     <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
       <w:body>
         <w:p><w:r><w:t>Landscape Research Summary Table</w:t></w:r></w:p>
         <w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/></w:sectPr>
       </w:body>
     </w:document>`
  );
  const docxBytes = await zip.generateAsync({ type: 'uint8array' });
  const parsedDocx = await parseDocxArrayBuffer(docxBytes, 'landscape_table.docx');
  assert.equal(parsedDocx.pageOrientation, 'landscape');

  // DOCX landscape detection via dimensions w:w > w:h without explicit w:orient
  const zip2 = new JSZipCtor();
  zip2.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
     <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
       <w:body>
         <w:p><w:r><w:t>Wide Sheet Report</w:t></w:r></w:p>
         <w:sectPr><w:pgSz w:w="15840" w:h="12240"/></w:sectPr>
       </w:body>
     </w:document>`
  );
  const docxBytes2 = await zip2.generateAsync({ type: 'uint8array' });
  const parsedDocx2 = await parseDocxArrayBuffer(docxBytes2, 'wide_sheet.docx');
  assert.equal(parsedDocx2.pageOrientation, 'landscape');

  // Real PDF landscape detection using jsPDF to build a landscape PDF
  const { jsPDF } = await import('jspdf');
  const landscapeDoc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  landscapeDoc.setFontSize(14);
  landscapeDoc.text('Landscape Analytical Findings Report', 40, 60);
  landscapeDoc.setFontSize(11);
  landscapeDoc.text(
    'This wide-format landscape document preserves its horizontal page layout across preview and export.',
    40,
    90
  );
  const landscapePdfBytes = new Uint8Array(landscapeDoc.output('arraybuffer'));
  const parsedPdf = await parsePdfArrayBuffer(landscapePdfBytes, 'landscape_findings.pdf');
  assert.equal(parsedPdf.pageOrientation, 'landscape');
});

test('qrBlobHelpers validate submission IDs, sanitize PDF filenames, and build deterministic Vercel Blob paths', async () => {
  const {
    VALID_QR_ID_RE,
    sanitizeQrDownloadFileName,
    getQrPdfPathname,
    getQrStatePathname,
  } = await import('../../server/qrBlobHelpers');

  assert.equal(VALID_QR_ID_RE.test('5628042'), true);
  assert.equal(VALID_QR_ID_RE.test('abc-123_XYZ'), true);
  assert.equal(VALID_QR_ID_RE.test('../etc/passwd'), false);
  assert.equal(VALID_QR_ID_RE.test(''), false);

  assert.equal(sanitizeQrDownloadFileName('db_report_Muskan_Shrestha.pdf'), 'db_report_Muskan_Shrestha.pdf');
  assert.equal(sanitizeQrDownloadFileName('Muskan Shrestha.pdf'), 'db_report_Muskan_Shrestha.pdf');
  assert.equal(sanitizeQrDownloadFileName('../../bad file!.pdf'), 'db_report_bad_file.pdf');
  assert.equal(sanitizeQrDownloadFileName(''), 'db_report_Author.pdf');

  assert.equal(getQrPdfPathname('5628042'), 'qr-reports/5628042/report.pdf');
  assert.equal(getQrStatePathname('5628042'), 'qr-reports/5628042/state.json');
});

test('Turnitin Plagiarism and Turnitin AI never highlight References or anything below across all heading variants, nested divs, <br> breaks, and subsequent pages', async () => {
  const {
    isReferenceHeadingText,
    isReferenceSectionBoundaryText,
    htmlFragmentContainsReferenceBoundary,
  } = await import('./highlightEngine');
  const {
    scaleTurnitinHighlightsToPercent,
    applyTurnitinHighlightsToPages,
    stripTurnitinHighlightsInReferencesAndBelow,
  } = await import('./turnitinEngine');
  const {
    scaleTurnitinAiHighlightsToPercent,
    extractTurnitinAiEligibleSentences,
    applyRealAiClassificationToTurnitinPages,
    stripTurnitinAiHighlightsInReferencesAndBelow,
  } = await import('./turnitinAiEngine');
  const { extractEligibleParagraphsFromPages } = await import('./plagiarismMatcher');

  // Heading variants must match
  for (const h of [
    'References',
    'CHAPTER 5: REFERENCES',
    'Section 7: References',
    'REFERENCES.',
    '• References',
    '[References]',
    'References and Sources',
    'Web References',
    'Sources Cited',
    'Further Reading',
    'Sources',
    '\u200BReferences\u200B',
    'References (APA 7th)',
    'References — IEEE',
  ]) {
    assert.equal(isReferenceHeadingText(h), true, `Expected reference heading match for: ${h}`);
  }

  // Normal prose mentioning "references" or "sources" must NOT false-trigger
  assert.equal(
    isReferenceHeadingText('References to prior studies demonstrate significant accuracy gains.'),
    false
  );
  assert.equal(
    isReferenceHeadingText('Sources of variability include temperature and humidity fluctuations.'),
    false
  );

  // <br> and inline [1] boundaries must match
  assert.equal(
    isReferenceSectionBoundaryText('References\n[1] Smith, J. (2022). Sample study.'),
    true
  );
  assert.equal(
    isReferenceSectionBoundaryText('References [1] Smith, J. (2022). Sample study.'),
    true
  );
  assert.equal(
    htmlFragmentContainsReferenceBoundary(
      '<p class="doc-p"><strong>References</strong><br />Continuation prose sentence after references.</p>'
    ),
    true
  );
  assert.equal(
    htmlFragmentContainsReferenceBoundary(
      '<div><p class="doc-p">Normal body text.</p><h3>References</h3><p class="doc-p">Entry one.</p></div>'
    ),
    true
  );

  const bodyBeforeRef =
    'This introductory paragraph presents our experimental methodology and empirical observations measured across twelve continuous growing seasons in controlled greenhouse plots.';
  const belowRefSamePage =
    'Trailing citation continuation written as a full prose paragraph that looks eligible by length and style but sits beneath the references heading and must never be highlighted.';
  const belowRefNextPage =
    'Appendix summary note placed on a later page after the references section that discusses supplementary calibration logs and must never be highlighted under any condition.';

  const pages = [
    {
      id: 't-p1',
      html: [
        `<div><p class="doc-p">${bodyBeforeRef}</p>`,
        '<h3>CHAPTER 6: REFERENCES</h3>',
        `<p class="doc-p">${belowRefSamePage}</p></div>`,
      ].join('\n'),
    },
    {
      id: 't-p2',
      html: `<p class="doc-p">${belowRefNextPage}</p>`,
    },
  ];

  // 1. Plagiarism paragraph extractor skips References and everything below (nested div + next page)
  const extractedPlag = extractEligibleParagraphsFromPages(pages);
  assert.equal(extractedPlag.length, 1);
  assert.equal(extractedPlag[0].text.includes('experimental methodology'), true);
  assert.equal(extractedPlag.some((p) => p.text.includes('Trailing citation')), false);
  assert.equal(extractedPlag.some((p) => p.text.includes('Appendix summary note')), false);

  // 2. Turnitin Plagiarism 100% scaling highlights body ONLY and ZERO below References
  const plagSources = [
    { id: 's1', rank: 1, category: 'Internet' as const, name: 'example.com', similarityPercent: 100 },
  ];
  const scaledPlag = scaleTurnitinHighlightsToPercent(pages, 100, plagSources);
  assert.equal(scaledPlag.pages[0].html.includes('data-turnitin-hl="true"'), true);
  const afterRefStart = scaledPlag.pages[0].html.indexOf('CHAPTER 6: REFERENCES');
  assert.ok(afterRefStart > 0);
  assert.equal(scaledPlag.pages[0].html.slice(afterRefStart).includes('data-turnitin-hl="true"'), false);
  assert.equal(scaledPlag.pages[1].html.includes('data-turnitin-hl="true"'), false);

  // 3. applyTurnitinHighlightsToPages with preserveExisting=true STRIPS illegal highlights at/below References
  const preHighlightedPlag = [
    {
      id: 'pre-1',
      html: [
        `<p class="doc-p"><span class="turnitin-hl turnitin-hl-c1" data-turnitin-hl="true" data-source-index="1">Body highlight kept</span> ${bodyBeforeRef}</p>`,
        '<p class="doc-p"><strong>References</strong><br /><span class="turnitin-hl turnitin-hl-c1" data-turnitin-hl="true" data-source-index="1">Must strip</span></p>',
        `<p class="doc-p"><span class="turnitin-hl turnitin-hl-c2" data-turnitin-hl="true" data-source-index="2">${belowRefSamePage}</span></p>`,
      ].join('\n'),
    },
    {
      id: 'pre-2',
      html: `<p class="doc-p"><span class="turnitin-hl turnitin-hl-c3" data-turnitin-hl="true" data-source-index="3">${belowRefNextPage}</span></p>`,
    },
  ];
  const appliedPlag = applyTurnitinHighlightsToPages(
    preHighlightedPlag,
    [{ phrase: 'Appendix summary note placed on a later page', sourceRank: 1 }],
    2,
    true
  );
  assert.equal(appliedPlag.pages[0].html.includes('data-turnitin-hl="true" data-source-index="1">Body highlight kept'), true);
  const preRefIdx = appliedPlag.pages[0].html.indexOf('References');
  assert.equal(appliedPlag.pages[0].html.slice(preRefIdx).includes('data-turnitin-hl="true"'), false);
  assert.equal(appliedPlag.pages[1].html.includes('data-turnitin-hl="true"'), false);

  const strippedPlag = stripTurnitinHighlightsInReferencesAndBelow(preHighlightedPlag);
  assert.equal(strippedPlag.stripped, true);
  assert.equal(strippedPlag.pages[0].html.includes('Body highlight kept'), true);
  assert.equal(strippedPlag.pages[0].html.includes('data-turnitin-hl="true" data-source-index="1">Body highlight kept'), true);
  assert.equal(strippedPlag.pages[1].html.includes('data-turnitin-hl="true"'), false);

  // 4. Turnitin AI 100% (60% cyan + 40% purple) highlights body ONLY and ZERO below References
  const scaledAi = scaleTurnitinAiHighlightsToPercent(pages, 60, 40, false);
  const aiRefIdx = scaledAi.pages[0].html.indexOf('CHAPTER 6: REFERENCES');
  assert.ok(aiRefIdx > 0);
  assert.equal(scaledAi.pages[0].html.slice(0, aiRefIdx).includes('data-trn-ai-hl='), true);
  assert.equal(scaledAi.pages[0].html.slice(aiRefIdx).includes('data-trn-ai-hl='), false);
  assert.equal(scaledAi.pages[1].html.includes('data-trn-ai-hl='), false);

  // 5. Turnitin AI eligible sentence extraction skips References and everything below
  const aiEligible = extractTurnitinAiEligibleSentences(pages);
  assert.ok(aiEligible.sentences.length >= 1);
  assert.equal(aiEligible.sentences.some((s) => s.text.includes('Trailing citation')), false);
  assert.equal(aiEligible.sentences.some((s) => s.text.includes('Appendix summary note')), false);

  // 6. applyRealAiClassificationToTurnitinPages refuses to highlight stale entries below References
  const forcedBelowRef = applyRealAiClassificationToTurnitinPages(
    pages,
    [
      {
        id: 'stale-ref',
        pageIndex: 1,
        blockIndex: 0,
        start: 0,
        end: belowRefNextPage.length,
        wordCount: 25,
        text: belowRefNextPage,
      },
    ],
    [{ id: 'stale-ref', label: 'ai-only', aiConfidence: 0.99 }],
    50,
    false
  );
  assert.equal(forcedBelowRef.pages[1].html.includes('data-trn-ai-hl='), false);
  assert.equal(forcedBelowRef.overallAiPercent, 0);

  // 7. stripTurnitinAiHighlightsInReferencesAndBelow clears cyan/purple at/below References only
  const preHighlightedAi = [
    {
      id: 'ai-pre-1',
      html: [
        `<p class="doc-p"><span class="turnitin-ai-hl turnitin-ai-cyan" data-trn-ai-hl="ai-only">Body AI kept</span> ${bodyBeforeRef}</p>`,
        '<p class="doc-p"><strong>References</strong><br /><span class="turnitin-ai-hl turnitin-ai-purple" data-trn-ai-hl="ai-paraphrased">Must strip</span></p>',
      ].join('\n'),
    },
    {
      id: 'ai-pre-2',
      html: `<p class="doc-p"><span class="turnitin-ai-hl turnitin-ai-cyan" data-trn-ai-hl="ai-only">${belowRefNextPage}</span></p>`,
    },
  ];
  const strippedAi = stripTurnitinAiHighlightsInReferencesAndBelow(preHighlightedAi);
  assert.equal(strippedAi.stripped, true);
  assert.equal(strippedAi.pages[0].html.includes('data-trn-ai-hl="ai-only">Body AI kept'), true);
  assert.equal(strippedAi.pages[0].html.includes('data-trn-ai-hl="ai-paraphrased"'), false);
  assert.equal(strippedAi.pages[1].html.includes('data-trn-ai-hl='), false);
});

test('Turnitin Plagiarism merges consecutive same-source highlights separated only by whitespace into one continuous highlight with one badge', async () => {
  const {
    buildTurnitinHighlightMarkup,
    mergeAdjacentSameSourceTurnitinSpansInHtml,
    countTurnitinHighlightedWords,
    scaleTurnitinHighlightsToPercent,
  } = await import('./turnitinEngine');

  // 1. Exact user example: two Source #1 spans separated by a single space merge into one
  const partA = 'These tablets are placed in the vagina and provide slow release of';
  const partB = 'the drug in the vagina. These are generally oval or pear-shaped.';
  const trailing = ' These tablets are mainly used for antibacterial and antiseptic agents.';
  const splitHtml = `<p class="doc-p">${buildTurnitinHighlightMarkup(partA, 1)} ${buildTurnitinHighlightMarkup(partB, 1)}${trailing}</p>`;
  const merged = mergeAdjacentSameSourceTurnitinSpansInHtml(splitHtml);

  assert.equal((merged.match(/data-turnitin-hl="true"/g) || []).length, 1);
  assert.equal((merged.match(/class="turnitin-gutter-anchor"/g) || []).length, 1);
  assert.equal(
    countTurnitinHighlightedWords([{ id: 'm1', html: merged }]),
    `${partA} ${partB}`.split(/\s+/).length
  );
  assert.equal(merged.includes('slow release of the drug in the vagina'), true);

  // 2. Three consecutive same-source spans (with space & &nbsp;) merge into one
  const tripleHtml = `<p class="doc-p">${buildTurnitinHighlightMarkup('Alpha beta', 2)} ${buildTurnitinHighlightMarkup('gamma delta', 2)}&nbsp;${buildTurnitinHighlightMarkup('epsilon zeta', 2)}</p>`;
  const mergedTriple = mergeAdjacentSameSourceTurnitinSpansInHtml(tripleHtml);
  assert.equal((mergedTriple.match(/data-turnitin-hl="true"/g) || []).length, 1);
  assert.equal((mergedTriple.match(/class="turnitin-gutter-anchor"/g) || []).length, 1);

  // 3. Different sources (#1 then #2) separated by a single space stay separate
  const diffSourcesHtml = `<p class="doc-p">${buildTurnitinHighlightMarkup('First source span', 1)} ${buildTurnitinHighlightMarkup('Second source span', 2)}</p>`;
  const mergedDiff = mergeAdjacentSameSourceTurnitinSpansInHtml(diffSourcesHtml);
  assert.equal((mergedDiff.match(/data-turnitin-hl="true"/g) || []).length, 2);
  assert.equal((mergedDiff.match(/class="turnitin-gutter-anchor"/g) || []).length, 2);

  // 4. Same source separated by an unhighlighted word stays separate
  const gapWordHtml = `<p class="doc-p">${buildTurnitinHighlightMarkup('First phrase here', 1)} unhighlighted ${buildTurnitinHighlightMarkup('second phrase here', 1)}</p>`;
  const mergedGapWord = mergeAdjacentSameSourceTurnitinSpansInHtml(gapWordHtml);
  assert.equal((mergedGapWord.match(/data-turnitin-hl="true"/g) || []).length, 2);

  // 5. Scaling to 100% with one source produces ONE continuous highlight per paragraph
  const scaled = scaleTurnitinHighlightsToPercent(
    [
      {
        id: 'p-merge',
        html: `<p class="doc-p">${partA} ${partB}${trailing}</p>`,
      },
    ],
    100,
    [{ id: 's1', rank: 1, category: 'Internet', name: 'example.com', similarityPercent: 100 }]
  );
  assert.equal((scaled.pages[0].html.match(/data-turnitin-hl="true"/g) || []).length, 1);
  assert.equal((scaled.pages[0].html.match(/class="turnitin-gutter-anchor"/g) || []).length, 1);
  assert.equal(scaled.matchGroupCount, 1);
});

test('paginateBlocks and docxParser keep Title/Abstract together, prevent orphan headings, split huge paragraphs, and keep metadata/captions as paragraphs', async () => {
  const { isDividerBlock } = await import('./reportMath');
  const JSZip = (await import('jszip')).default;

  // Build a real .docx mimicking the user's L-Histidine manuscript structure
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>'
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:body>
        <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="28"/></w:rPr><w:t>Crystal Growth, Structural and Vibrational Characterization of Pure L-Histidine Single Crystals for Optoelectronic applications</w:t></w:r></w:p>
        <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/><w:i/></w:rPr><w:t>N. Rajasekar 1, K. Balasubramanian 2*</w:t></w:r></w:p>
        <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:i/></w:rPr><w:t>1Research scholar (Reg.No: 22211072131006), PG and Research department of physics, The M.D.T Hindu college, Pettai, Tirunelveli-627010, Tamilnadu, India.</w:t></w:r></w:p>
        <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:i/></w:rPr><w:t>2*The principal and the Head, PG and Research department of physics, The M.D.T Hindu college, Pettai, Tirunelveli-627010, Tamilnadu, India.</w:t></w:r></w:p>
        <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:i/></w:rPr><w:t>1,2*Affiliated to Manonmaniam Sundarnar University, Abishekapatti-627012, Tirunelveli, Tamilnadu, India.</w:t></w:r></w:p>
        <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Corresponding author.</w:t></w:r></w:p>
        <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Correspondence: K. Balasubramanian</w:t></w:r></w:p>
        <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>E-mail : *rs9012618@gmail.com</w:t></w:r></w:p>
        <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Abstract</w:t></w:r></w:p>
        <w:p><w:r><w:t>--------------------------------------------------------------------------------------</w:t></w:r></w:p>
        <w:p><w:pPr><w:jc w:val="both"/></w:pPr><w:r><w:t>${'Pure L-histidine single crystals were successfully grown at room temperature using the slow solvent evaporation technique. The structural and vibrational characteristics were investigated using powder X-ray diffraction and FTIR spectroscopy. '.repeat(5).trim()}</w:t></w:r></w:p>
        <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>2). Crystal Growth Procedure</w:t></w:r></w:p>
        <w:p><w:pPr><w:jc w:val="both"/></w:pPr><w:r><w:t>${'Pure L-histidine single crystals were grown at room temperature using the slow solvent evaporation technique with deionized water stirred continuously for six hours to ensure a homogeneous aqueous solution. '.repeat(22).trim()}</w:t></w:r></w:p>
        <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Fig. 1 (a) Photographic image of L-Histidine (Pure) crystals</w:t></w:r></w:p>
        <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>3). Results and discussion</w:t></w:r></w:p>
        <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>3.1). Powder XRD</w:t></w:r></w:p>
        <w:p><w:pPr><w:jc w:val="both"/></w:pPr><w:r><w:t>${'Powder X-ray diffraction analysis was carried out to investigate the crystalline nature, phase purity, and structural periodicity of the grown single crystals. '.repeat(6).trim()}</w:t></w:r></w:p>
      </w:body>
    </w:document>`
  );

  const bytes = await zip.generateAsync({ type: 'uint8array' });
  const parsed = await parseDocxArrayBuffer(bytes, 'l_histidine.docx');

  const findBlock = (needle: string) =>
    parsed.blocks.find((b) =>
      (b.type === 'heading' || b.type === 'paragraph') &&
      b.segments.map((s) => s.text).join('').includes(needle)
    );

  // Metadata, captions, emails, authors, and divider lines must NOT become headings
  assert.equal(findBlock('N. Rajasekar')?.type, 'paragraph');
  assert.equal(findBlock('Correspondence:')?.type, 'paragraph');
  assert.equal(findBlock('E-mail')?.type, 'paragraph');
  assert.equal(findBlock('Fig. 1 (a)')?.type, 'paragraph');
  assert.equal(isDividerBlock(findBlock('-----')!), true);

  // Real section headings must remain headings
  assert.equal(findBlock('Abstract')?.type, 'heading');
  assert.equal(findBlock('2). Crystal Growth Procedure')?.type, 'heading');
  assert.equal(findBlock('3). Results and discussion')?.type, 'heading');
  assert.equal(findBlock('3.1). Powder XRD')?.type, 'heading');

  // Paginate onto standard sheet height (~910px)
  const pages = paginateBlocks(parsed.blocks, 910);

  // Page 1 must contain Title, Abstract, divider, AND the Abstract body paragraph!
  const page1Text = pages[0]
    .map((b) => (b.type === 'heading' || b.type === 'paragraph' ? b.segments.map((s) => s.text).join('') : ''))
    .join('\n');
  assert.ok(page1Text.includes('Abstract'), 'Page 1 must contain Abstract heading');
  assert.ok(
    page1Text.includes('Pure L-histidine single crystals were successfully grown'),
    'Page 1 must keep the Abstract paragraph together with Abstract heading'
  );

  // NO page may ever consist solely of headings/dividers (no orphan pages like Page 6 or Page 7)
  for (let idx = 0; idx < pages.length; idx++) {
    const hasNonHeadingContent = pages[idx].some(
      (b) => b.type !== 'heading' && !isDividerBlock(b)
    );
    assert.ok(
      hasNonHeadingContent,
      `Page ${idx + 1} must not contain only orphaned headings/dividers`
    );
  }

  // Every single word across all blocks must be preserved after splitting
  const originalWords = parsed.blocks
    .map((b) => (b.type === 'heading' || b.type === 'paragraph' ? b.segments.map((s) => s.text).join('') : ''))
    .join(' ')
    .trim()
    .split(/\s+/);
  const paginatedWords = pages
    .flat()
    .map((b) => (b.type === 'heading' || b.type === 'paragraph' ? b.segments.map((s) => s.text).join('') : ''))
    .join(' ')
    .trim()
    .split(/\s+/);
  assert.equal(paginatedWords.length, originalWords.length);
});






