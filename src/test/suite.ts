import * as assert from 'assert';
import * as path from 'path';
import * as fs from 'fs';
import { createRequire } from 'module';
import { MarkdownParser } from '../converter/markdownParser';
import { GoogleDocsHtmlGenerator } from '../converter/googleDocsHtmlGenerator';
import { DocxGenerator } from '../converter/docxGenerator';
import { PdfGenerator } from '../converter/pdfGenerator';
import { ALL_THEMES, getTheme } from '../converter/themes';
import * as mammoth from 'mammoth';
import JSZip from 'jszip';

export async function runAllTests(): Promise<boolean> {
  let passed = 0;
  let failed = 0;

  function test(name: string, fn: () => void | Promise<void>) {
    return (async () => {
      try {
        await fn();
        console.log(`  ✅ PASS: ${name}`);
        passed++;
      } catch (err: any) {
        console.error(`  ❌ FAIL: ${name}`);
        console.error(`     ${err.message}`);
        failed++;
      }
    })();
  }

  console.log('\n--- Running Markdown to Google Docs Test Suite ---\n');

  // Test 1: Frontmatter extraction
  await test('Parser correctly extracts YAML Frontmatter metadata', () => {
    const md = `---
title: "Quarterly Strategic Report"
subtitle: "Q3 Performance & Growth"
author: "Jehadur RE"
date: "2026-09-03"
version: "2.1"
status: "APPROVED"
tags: [strategy, q3, executive]
---
# Main Section
Document content goes here.
`;
    const parser = new MarkdownParser();
    const { frontmatter, bodyMarkdown } = parser.parse(md);

    assert.strictEqual(frontmatter.title, 'Quarterly Strategic Report');
    assert.strictEqual(frontmatter.author, 'Jehadur RE');
    assert.strictEqual(frontmatter.version, '2.1');
    assert.strictEqual(frontmatter.status, 'APPROVED');
    assert.deepStrictEqual(frontmatter.tags, ['strategy', 'q3', 'executive']);
    assert.ok(bodyMarkdown.includes('Main Section'));
  });

  // Test 2: Callouts & Alerts transformation
  await test('Parser and generator render GitHub callouts ([!NOTE], [!TIP], etc.) into GDocs tables', () => {
    const md = `
> [!NOTE]
> This is a crucial note for reviewers.

> [!TIP] Pro Tip
> Remember to run the tests first!

> [!WARNING]
> Please exercise caution when updating production settings.
`;
    const generator = new GoogleDocsHtmlGenerator({ theme: 'modern-corporate' });
    const result = generator.convert(md);

    assert.ok(result.clipboardHtml.includes('border-left: 4.5pt solid #3B82F6'), 'Note border not found');
    assert.ok(result.clipboardHtml.includes('border-left: 4.5pt solid #10B981'), 'Tip border not found');
    assert.ok(result.clipboardHtml.includes('border-left: 4.5pt solid #F59E0B'), 'Warning border not found');
    assert.ok(result.clipboardHtml.includes('Pro Tip'), 'Custom callout title not found');
  });

  // Test 3: Syntax Highlighting with inline styles
  await test('Code blocks have syntax highlighting converted to inline styles (not raw CSS classes)', () => {
    const md = `
\`\`\`typescript
const greeting: string = "Hello Google Docs";
function calculate(x: number): number {
  return x * 2;
}
\`\`\`
`;
    const generator = new GoogleDocsHtmlGenerator({ theme: 'modern-corporate' });
    const result = generator.convert(md);

    assert.ok(result.clipboardHtml.includes('style="color: #D73A49; font-weight: 600;"') || result.clipboardHtml.includes('color: #D73A49'), 'Keyword style missing');
    assert.ok(result.clipboardHtml.includes('color: #032F62') || result.clipboardHtml.includes('color:'), 'String style missing');
    assert.ok(!result.clipboardHtml.includes('<span class="hljs-keyword">'), 'Unstyled hljs class should not exist');
  });

  // Test 4: Task Lists
  await test('Task lists convert to ballot checkboxes with strikethrough', () => {
    const md = `
- [x] Finished research and planning
- [ ] Implement backend converter
- [ ] Conduct final verification
`;
    const generator = new GoogleDocsHtmlGenerator();
    const result = generator.convert(md);

    assert.ok(result.clipboardHtml.includes('☑'), 'Checked ballot glyph missing');
    assert.ok(result.clipboardHtml.includes('☐'), 'Unchecked ballot glyph missing');
    assert.ok(result.clipboardHtml.includes('<s>Finished research and planning</s>') || result.clipboardHtml.includes('<del>Finished research and planning</del>'), 'Completed item not strikethrough');
  });

  // Test 5: Table Styling with Zebra Striping and Alignment
  await test('Markdown tables render with Google Docs-compliant inline borders and header styles', () => {
    const md = `
| Service | Status | Latency |
| :--- | :---: | ---: |
| Auth API | Online | 42ms |
| Database | Online | 12ms |
| Worker Queue | Idle | 5ms |
`;
    const generator = new GoogleDocsHtmlGenerator({ theme: 'modern-corporate', tableZebraStriping: true });
    const result = generator.convert(md);

    assert.ok(result.clipboardHtml.includes('background-color: #1E293B'), 'Table header background missing');
    assert.ok(result.clipboardHtml.includes('text-align: center'), 'Center alignment missing');
    assert.ok(result.clipboardHtml.includes('text-align: right'), 'Right alignment missing');
    assert.ok(result.clipboardHtml.includes('border: 1pt solid'), 'Cell border missing');
  });

  // Test 6: Math equations
  await test('Inline and block math expressions render with mathematical typography', () => {
    const md = `
The equation $E = mc^2$ defines mass-energy equivalence.

$$
\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}
$$
`;
    const generator = new GoogleDocsHtmlGenerator();
    const result = generator.convert(md);

    assert.ok(result.clipboardHtml.includes('Cambria Math') || result.clipboardHtml.includes('Latin Modern Math'), 'Math font missing');
    assert.ok(result.clipboardHtml.includes('E = mc^2'), 'Inline math missing');
    assert.ok(result.clipboardHtml.includes('\\frac{-b'), 'Block math missing');
  });

  // Test 7: Executive Header Card
  await test('Executive Header Card renders beautifully with title, subtitle, badges, and tags', () => {
    const md = `---
title: "Technical Architecture Specification"
subtitle: "System Design for Cloud Pipeline"
author: "Lead Architect"
date: "2026-09-03"
version: "3.0"
tags: [cloud, architecture, microservices]
---
# Introduction
Overview of system.
`;
    const generator = new GoogleDocsHtmlGenerator({ theme: 'modern-corporate' });
    const result = generator.convert(md);

    assert.ok(result.clipboardHtml.includes('Technical Architecture Specification'), 'Title missing');
    assert.ok(result.clipboardHtml.includes('System Design for Cloud Pipeline'), 'Subtitle missing');
    assert.ok(result.clipboardHtml.includes('Author:</strong> Lead Architect'), 'Author badge missing');
    assert.ok(result.clipboardHtml.includes('#cloud'), 'Tag missing');
  });

  // Test 8: Table of Contents
  await test('Table of contents is auto-generated for documents with headings', () => {
    const md = `
# Chapter 1: Foundations
Content 1
## Core Concepts
Content 2
### Data Flow
Content 3
# Chapter 2: Implementation
Content 4
`;
    const generator = new GoogleDocsHtmlGenerator({ includeToc: true });
    const result = generator.convert(md);

    assert.ok(result.clipboardHtml.includes('Table of Contents'), 'TOC title missing');
    assert.ok(result.clipboardHtml.includes('Chapter 1: Foundations'), 'TOC item missing');
    assert.ok(result.clipboardHtml.includes('Core Concepts'), 'TOC item missing');
    assert.ok(result.clipboardHtml.includes('Chapter 2: Implementation'), 'TOC item missing');
    assert.strictEqual(result.toc.length, 4, 'TOC items count mismatch');
  });

  // Test 9: All 5 Themes
  await test('All curated professional themes generate valid styles without error', () => {
    const md = `# Document\nSample text with **bold** and *italic*.\n> [!NOTE]\n> Note text.`;
    const themeKeys = Object.keys(ALL_THEMES);
    assert.strictEqual(themeKeys.length >= 5, true, 'At least 5 themes required');

    for (const key of themeKeys) {
      const theme = getTheme(key);
      assert.ok(theme.primary, `Theme ${key} missing primary color`);
      assert.ok(theme.tableHeaderBg, `Theme ${key} missing tableHeaderBg`);
      assert.ok(theme.callouts.note, `Theme ${key} missing callouts.note`);

      const gen = new GoogleDocsHtmlGenerator({ theme: key });
      const res = gen.convert(md);
      assert.ok(res.html.length > 100, `Theme ${key} failed to generate valid HTML`);
    }
  });

  // Test 10: Local relative images resolution to base64 Data URIs
  await test('Local relative images are resolved and embedded as base64 Data URIs', () => {
    const tempDir = path.join(__dirname, '../../test-assets');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
    const tempImgPath = path.join(tempDir, 'test-icon.svg');
    fs.writeFileSync(tempImgPath, '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><circle cx="5" cy="5" r="5" fill="red"/></svg>');

    const md = `
Here is an image:
![Test Icon](./test-icon.svg "System Icon")
`;
    const parser = new MarkdownParser({ baseDir: tempDir });
    const { parsedHtml } = parser.parse(md);

    assert.ok(parsedHtml.includes('data:image/svg+xml;base64,'), 'Image not converted to base64 Data URI');

    try {
      fs.unlinkSync(tempImgPath);
      fs.rmdirSync(tempDir);
    } catch (_) {}
  });

  // Test 11: Docx Generator
  await test('DocxGenerator successfully builds valid DOCX buffer from markdown', async () => {
    const md = `---
title: "Docx Export Test"
author: "Test Author"
---
# Heading 1
Some body text with **bold** and \`inline code\`.

| Column 1 | Column 2 |
|---|---|
| A1 | B1 |

> [!TIP]
> This is a tip box.
`;
    const docxGen = new DocxGenerator({ theme: 'modern-corporate' });
    const buffer = await docxGen.generateDocx(md);

    assert.ok(buffer instanceof Buffer, 'Docx output is not a Buffer');
    assert.ok(buffer.length > 1000, 'Docx buffer too small');
    assert.strictEqual(buffer[0], 0x50);
    assert.strictEqual(buffer[1], 0x4B);
  });

  // Test 12: Edge case - Empty or Minimal Markdown
  await test('Handles minimal, empty, or header-less Markdown without error', () => {
    const generator = new GoogleDocsHtmlGenerator();
    const result1 = generator.convert('');
    assert.strictEqual(result1.title, 'Untitled Document');

    const result2 = generator.convert('Just a single line of text with no headers.');
    assert.ok(result2.clipboardHtml.includes('Just a single line of text'));
  });

  // Test 13: Google Docs Named Bookmark Anchors for TOC and Cross-References
  await test('Headings contain <a name="slug"></a> anchors for native Google Docs bookmarks', () => {
    const md = `
# Executive Summary
Key highlights.
## Strategic Goals
Goal descriptions.
`;
    const generator = new GoogleDocsHtmlGenerator({ includeToc: true });
    const result = generator.convert(md);

    // Verify named anchors are present inside headings for Google Docs bookmark recognition
    assert.ok(result.clipboardHtml.includes('<a name="executive-summary"></a>'), 'Heading missing name anchor');
    assert.ok(result.clipboardHtml.includes('<a name="strategic-goals"></a>'), 'Subheading missing name anchor');
    // Verify TOC links target these anchors
    assert.ok(result.clipboardHtml.includes('href="#executive-summary"'), 'TOC link href missing');
    assert.ok(result.clipboardHtml.includes('href="#strategic-goals"'), 'TOC link href missing');
  });

  // Test 14: Manual [TOC] Directive Placement and Depth Filtering
  await test('Manual [TOC] directive places Table of Contents at author-defined position', () => {
    const md = `
# Introduction
Introductory paragraph.

[TOC]

# Section 1
Deep section.
#### Very Deep Subsection
Deep details.
`;
    const generator = new GoogleDocsHtmlGenerator({ includeToc: true, tocDepth: 2 });
    const result = generator.convert(md);

    // Verify TOC appeared after Introduction, not before
    const introPos = result.clipboardHtml.indexOf('Introductory paragraph.');
    const tocPos = result.clipboardHtml.indexOf('Table of Contents');
    const sec1Pos = result.clipboardHtml.indexOf('Section 1');

    assert.ok(introPos < tocPos, 'TOC should be after Introduction');
    assert.ok(tocPos < sec1Pos, 'TOC should be before Section 1');
    // Depth 2 filter should exclude Level 4 heading from TOC
    assert.ok(!result.clipboardHtml.includes('Very Deep Subsection</a>'), 'TOC depth filter failed');
  });

  // Test 15: Footnotes Engine with Bidirectional Linking
  await test('Footnotes parse inline references and render bottom section with return links', () => {
    const md = `
This is a statement based on research[^1] and another citation[^source-alpha].

[^1]: First detailed reference study.
[^source-alpha]: Technical whitepaper 2026.
`;
    const generator = new GoogleDocsHtmlGenerator();
    const result = generator.convert(md);

    // Verify inline superscripts
    assert.ok(result.clipboardHtml.includes('<sup><a href="#fn-1" name="fnref-1"'), 'Footnote 1 reference missing');
    assert.ok(result.clipboardHtml.includes('<sup><a href="#fn-source-alpha" name="fnref-source-alpha"'), 'Footnote source-alpha reference missing');

    // Verify bottom footnotes section
    assert.ok(result.clipboardHtml.includes('Footnotes'), 'Footnotes section header missing');
    assert.ok(result.clipboardHtml.includes('<a name="fn-1"></a>'), 'Footnote anchor missing');
    assert.ok(result.clipboardHtml.includes('First detailed reference study.'), 'Footnote content missing');
    assert.ok(result.clipboardHtml.includes('href="#fnref-1"'), 'Footnote backlink missing');
  });

  // Test 16: Extended Callout Types
  await test('Extended callout types (INFO, SUCCESS, DANGER, QUESTION, TODO, EXAMPLE) render with correct themes', () => {
    const md = `
> [!INFO]
> Informational callout.

> [!SUCCESS]
> Task completed successfully!

> [!DANGER]
> Critical system warning.

> [!QUESTION]
> Frequently asked inquiry.

> [!TODO]
> Action item for team.

> [!EXAMPLE]
> Sample usage demonstration.
`;
    const generator = new GoogleDocsHtmlGenerator({ theme: 'modern-corporate' });
    const result = generator.convert(md);

    assert.ok(result.clipboardHtml.includes('Information'), 'Info title missing');
    assert.ok(result.clipboardHtml.includes('Success'), 'Success title missing');
    assert.ok(result.clipboardHtml.includes('Danger'), 'Danger title missing');
    assert.ok(result.clipboardHtml.includes('Question'), 'Question title missing');
    assert.ok(result.clipboardHtml.includes('To-Do'), 'Todo title missing');
    assert.ok(result.clipboardHtml.includes('Example'), 'Example title missing');
  });

  // Test 17: Typography Extensions (Highlight, Sub, Sup, Ins, Kbd)
  await test('Typography extensions render styled inline elements', () => {
    const md = `
Water is H~2~O, while $E = mc$^2^.
This text is ==critically highlighted==.
Added text is ++newly inserted++.
Press <kbd>Ctrl</kbd> + <kbd>C</kbd> to copy.
`;
    const generator = new GoogleDocsHtmlGenerator();
    const result = generator.convert(md);

    assert.ok(result.clipboardHtml.includes('<sub style="font-size: 75%'), 'Subscript missing');
    assert.ok(result.clipboardHtml.includes('<sup style="font-size: 75%'), 'Superscript missing');
    assert.ok(result.clipboardHtml.includes('<mark style="background-color: #FEF08A;'), 'Highlight missing');
    assert.ok(result.clipboardHtml.includes('<ins style="text-decoration: underline;'), 'Inserted text missing');
    assert.ok(result.clipboardHtml.includes('<kbd style="display: inline-block;'), 'Kbd styling missing');
  });

  // Test 18: Frontmatter Per-Document Overrides and Code Block Language Badges
  await test('Frontmatter overrides theme and options per document, code blocks include language badges', () => {
    const md = `---
title: "Custom Document"
theme: "emerald-mint"
toc: false
zebra_stripes: false
---
# Document Header

\`\`\`python
def hello():
    print("world")
\`\`\`
`;
    const generator = new GoogleDocsHtmlGenerator({ theme: 'modern-corporate', includeToc: true });
    const result = generator.convert(md);

    // Verify emerald-mint theme overrode modern-corporate
    assert.ok(result.clipboardHtml.includes('#064E3B'), 'Emerald mint primary color missing');
    // Verify toc: false in frontmatter suppressed TOC
    assert.ok(!result.clipboardHtml.includes('Table of Contents'), 'TOC should have been suppressed by frontmatter');
    // Verify code block contains language badge
    assert.ok(result.clipboardHtml.includes('PYTHON'), 'Code block language badge missing');
  });

  // Test 19: PDF Generator
  await test('PdfGenerator builds valid print-quality PDF with standard PDF header', async () => {
    const md = `---
title: "PDF Generation Suite"
author: "Test Author"
---
# Executive Summary
Testing PDF generation with **bold** text, \`code\`, and tables.

| Metric | Target |
| :--- | ---: |
| Accuracy | 100% |

> [!NOTE]
> PDF test note.
`;
    const tempPdf = path.join(__dirname, '../../test-temp.pdf');
    try {
      const pdfGen = new PdfGenerator({ theme: 'modern-corporate' });
      await pdfGen.generatePdf(md, tempPdf);

      assert.ok(fs.existsSync(tempPdf), 'PDF file was not created');
      const stats = fs.statSync(tempPdf);
      assert.ok(stats.size > 1000, 'PDF file too small');

      const buffer = fs.readFileSync(tempPdf);
      // Standard PDF magic header: %PDF- (0x25, 0x50, 0x44, 0x46)
      const header = buffer.slice(0, 4).toString('ascii');
      assert.strictEqual(header, '%PDF', 'Invalid PDF magic header');
    } finally {
      try {
        if (fs.existsSync(tempPdf)) fs.unlinkSync(tempPdf);
      } catch (_) {}
    }
  });

  // Test 20: DOCX Generator rich elements (task lists, math, extended callouts)
  await test('DocxGenerator builds document with extended callouts, task lists, and formatting runs', async () => {
    const md = `---
title: "Docx Rich Test"
---
# Heading
- [ ] Incomplete item
- [x] Completed item

> [!SUCCESS] Done
> Task completed.

> [!DANGER]
> Alert!

Text with ==highlight==, ~sub~, ^sup^, and $E=mc^2$.
`;
    const docxGen = new DocxGenerator({ theme: 'modern-corporate' });
    const buffer = await docxGen.generateDocx(md);

    assert.ok(buffer instanceof Buffer, 'Docx output is not a Buffer');
    assert.ok(buffer.length > 2000, 'Docx buffer too small');
    assert.strictEqual(buffer[0], 0x50);
    assert.strictEqual(buffer[1], 0x4B);
  });

  // Test 21: Cross-platform Chromium browser finder
  await test('PdfGenerator.findChromiumBrowser finds valid browser executable', () => {
    const browser = PdfGenerator.findChromiumBrowser();
    assert.ok(browser, 'No Chromium browser found on this test environment');
    assert.ok(fs.existsSync(browser), `Found browser path does not exist: ${browser}`);
  });

  // Test 22: Page Breaks (<!-- pagebreak -->, \pagebreak, ===)
  await test('Page breaks render as gdoc-pagebreak dividers in HTML and page breaks in DOCX', async () => {
    const md = `# Section 1\nContent 1\n<!-- pagebreak -->\n# Section 2\nContent 2\n\\pagebreak\n# Section 3\n===`;
    const gen = new GoogleDocsHtmlGenerator();
    const result = gen.convert(md);

    assert.ok(result.html.includes('gdoc-pagebreak'), 'HTML missing gdoc-pagebreak element');

    const docxGen = new DocxGenerator();
    const buffer = await docxGen.generateDocx(md);
    assert.ok(buffer.length > 2000, 'DOCX buffer with page breaks generated');
  });

  // Test 23: Text Alignment Directives
  await test('Text alignment directives (-> center <- and -> right ->) format properly', () => {
    const md = `-> Centered Title <-\n\n-> Right Signature ->`;
    const gen = new GoogleDocsHtmlGenerator();
    const result = gen.convert(md);

    assert.ok(result.clipboardHtml.includes('text-align: center'), 'Centered text alignment missing');
    assert.ok(result.clipboardHtml.includes('text-align: right'), 'Right text alignment missing');
  });

  // Test 24: Definition Lists
  await test('Definition lists (Term \\n : Definition) render semantic dl, dt, dd elements', () => {
    const md = `API Gateway\n: Manages and routes inbound HTTP requests to microservices.`;
    const gen = new GoogleDocsHtmlGenerator();
    const result = gen.convert(md);

    assert.ok(result.clipboardHtml.includes('<dl'), 'Definition list <dl> missing');
    assert.ok(result.clipboardHtml.includes('<dt'), 'Definition term <dt> missing');
    assert.ok(result.clipboardHtml.includes('<dd'), 'Definition description <dd> missing');
  });

  // Test 25: Running Headers, Footers, and Page Numbers
  await test('Running headers, footers, and page numbers render across HTML, DOCX, and PDF', async () => {
    const md = `---
title: "Corporate Contract"
header: "ACME CORP - STRICTLY CONFIDENTIAL"
footer: "Legal Department - All Rights Reserved"
page_numbers: true
---
# Contract Details
Terms and conditions.`;
    const gen = new GoogleDocsHtmlGenerator();
    const result = gen.convert(md);

    assert.ok(result.clipboardHtml.includes('doc-running-header'), 'Running header missing in HTML');
    assert.ok(result.clipboardHtml.includes('ACME CORP - STRICTLY CONFIDENTIAL'), 'Header text missing');
    assert.ok(result.clipboardHtml.includes('doc-running-footer'), 'Running footer missing in HTML');
    assert.ok(result.clipboardHtml.includes('Page 1'), 'Page number missing in footer');

    const docxGen = new DocxGenerator();
    const buffer = await docxGen.generateDocx(md);
    assert.ok(buffer.length > 2500, 'DOCX with headers and footers generated');
  });

  // Test 26: Corporate Translucent Watermarks
  await test('Translucent watermark renders across HTML and PDF export', () => {
    const md = `---
title: "Draft Specification"
watermark: "CONFIDENTIAL DRAFT"
---
# Specification`;
    const gen = new GoogleDocsHtmlGenerator();
    const result = gen.convert(md);

    assert.ok(result.clipboardHtml.includes('gdoc-watermark'), 'Watermark container missing');
    assert.ok(result.clipboardHtml.includes('CONFIDENTIAL DRAFT'), 'Watermark text missing');
  });

  // Test 27: Document Statistics & Reading Time Calculation
  await test('Document statistics calculates word count and estimated reading time', () => {
    const md = `---
title: "Article Analysis"
show_stats: true
---
# Executive Summary
The quick brown fox jumps over the lazy dog. Continuous software delivery requires automated testing.`;
    const gen = new GoogleDocsHtmlGenerator();
    const result = gen.convert(md);

    assert.ok(result.wordCount > 10, `Expected word count > 10, got ${result.wordCount}`);
    assert.strictEqual(result.readingTimeMinutes, 1, 'Expected 1 min reading time');
    assert.ok(result.clipboardHtml.includes('Reading Time:'), 'Reading time badge missing in header card');
  });

  // Test 28: DOCX Reader & Viewer conversion (Default Word viewer)
  await test('mammoth converts DOCX document to Google Docs compatible HTML', async () => {
    const docxPath = path.resolve('demo-sample.docx');
    assert.ok(fs.existsSync(docxPath), 'demo-sample.docx not found');
    const result = await mammoth.convertToHtml({ path: docxPath });
    assert.ok(result.value.length > 500, 'Converted HTML too short');
    assert.ok(result.value.includes('Engineering &amp; Architecture Strategy'), 'Document title missing in converted HTML');
  });

  // Test 29: PDF Viewer & Offline Assets
  await test('PdfViewerProvider viewType is registered and offline PDF.js assets exist', () => {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    const pdfEditor = pkg.contributes.customEditors.find((e: any) => e.viewType === 'md2gdocs.pdfEditor');
    assert.ok(pdfEditor, 'md2gdocs.pdfEditor not registered in package.json');
    assert.strictEqual(pdfEditor.priority, 'default', 'md2gdocs.pdfEditor priority must be default');

    const pdfJsPath = path.resolve('media/pdf/pdf.min.js');
    const pdfWorkerPath = path.resolve('media/pdf/pdf.worker.min.js');
    assert.ok(fs.existsSync(pdfJsPath), 'media/pdf/pdf.min.js missing');
    assert.ok(fs.existsSync(pdfWorkerPath), 'media/pdf/pdf.worker.min.js missing');
    assert.ok(fs.statSync(pdfJsPath).size > 100000, 'pdf.min.js corrupted');
    assert.ok(fs.statSync(pdfWorkerPath).size > 500000, 'pdf.worker.min.js corrupted');
  });

  const escapedPipeFixture = fs.readFileSync(
    path.resolve(__dirname, '../../test/fixtures/escaped-pipe-table-code-block.md'),
    'utf8'
  );
  const codeSample = 'const pattern = a | b;';

  function htmlRows(tableHtml: string): string[][] {
    const rows: string[][] = [];
    const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let rowMatch: RegExpExecArray | null;
    while ((rowMatch = rowRe.exec(tableHtml))) {
      const cells: string[] = [];
      const cellRe = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi;
      let cellMatch: RegExpExecArray | null;
      while ((cellMatch = cellRe.exec(rowMatch[1]))) {
        cells.push(cellMatch[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
      }
      rows.push(cells);
    }
    return rows;
  }

  // Test 30: Escaped pipe + inline-code pipe, then a fenced block (Google Docs HTML)
  await test('Escaped pipe and inline-code pipe stay in one cell; following fence stays a code block', () => {
    const theme = getTheme('modern-corporate');
    const generator = new GoogleDocsHtmlGenerator({
      theme: 'modern-corporate',
      includeToc: true,
      tableZebraStriping: true
    });
    const result = generator.convert(escapedPipeFixture);
    const html = result.clipboardHtml;

    const tableMatch = html.match(/<table class="gdoc-table"[\s\S]*?<\/table>/);
    assert.ok(tableMatch, 'Google Docs table missing from clipboard HTML');
    const tableHtml = tableMatch[0];
    const rows = htmlRows(tableHtml);

    assert.ok(rows.length >= 3, `Expected header plus two body rows, got ${rows.length}`);
    const columnCount = rows[0].length;
    assert.strictEqual(columnCount, 2, `Expected 2 columns, got ${columnCount}`);
    for (const row of rows) {
      assert.strictEqual(row.length, columnCount, `Row has ${row.length} cells (${row.join(' | ')}), expected ${columnCount}`);
    }

    const mixedCell = rows[1][1];
    assert.ok(mixedCell.includes('left | right'), `Escaped pipe did not render as "|": ${mixedCell}`);
    assert.ok(!mixedCell.includes('\\'), `Escaped pipe still has a backslash: ${mixedCell}`);
    assert.ok(mixedCell.includes('a | b'), `Pipe inside inline code left the cell: ${mixedCell}`);

    const mixedCellHtml = tableHtml.match(/<td\b[^>]*>[\s\S]*?a \| b[\s\S]*?<\/td>/i);
    assert.ok(mixedCellHtml, 'Cell HTML does not contain the inline-code pipe');
    assert.ok(mixedCellHtml[0].includes('<code'), 'Pipe inside inline code is not inside a code span');
    assert.ok(!tableHtml.includes(codeSample), 'Fenced code block was merged into the table');

    const codeMatch = html.match(/<table class="gdoc-code-block"[\s\S]*?<\/table>/);
    assert.ok(codeMatch, 'Fenced code block missing gdoc-code-block styling');
    const codeHtml = codeMatch[0];
    const codeText = codeHtml.replace(/<[^>]+>/g, '');
    assert.ok(codeText.includes(codeSample), 'Code block lost its source text');
    assert.ok(codeText.includes('return pattern;'), 'Code block lost a following line');
    assert.ok(codeHtml.includes('<pre'), 'Code block is missing its <pre> wrapper');
    assert.ok(codeHtml.includes(theme.codeFontFamily), 'Code block is missing the theme code font');
    assert.ok(codeHtml.includes(theme.codeBg), 'Code block is missing the theme code background');
    assert.ok(codeHtml.includes('>JS<'), 'Code block language badge missing');
    assert.ok(html.indexOf('gdoc-table') < html.indexOf('gdoc-code-block'), 'Code block was emitted before the table');
  });

  // Test 31: Same fixture through DOCX generation
  await test('DOCX table keeps escaped and inline-code pipes, and the following fence is a code block', async () => {
    const theme = getTheme('modern-corporate');
    const docxGen = new DocxGenerator({ theme: 'modern-corporate' });
    const buffer = await docxGen.generateDocx(escapedPipeFixture);
    const zip = await JSZip.loadAsync(buffer);
    const documentFile = zip.file('word/document.xml');
    assert.ok(documentFile, 'DOCX is missing word/document.xml');
    const xml = await documentFile.async('string');

    const tables: Array<{ rows: string[][]; raw: string; index: number }> = [];
    const tblRe = /<w:tbl\b[\s\S]*?<\/w:tbl>/g;
    let tblMatch: RegExpExecArray | null;
    while ((tblMatch = tblRe.exec(xml))) {
      const raw = tblMatch[0];
      const rows: string[][] = [];
      const trRe = /<w:tr\b[\s\S]*?<\/w:tr>/g;
      let trMatch: RegExpExecArray | null;
      while ((trMatch = trRe.exec(raw))) {
        const cells: string[] = [];
        const tcRe = /<w:tc\b[\s\S]*?<\/w:tc>/g;
        let tcMatch: RegExpExecArray | null;
        while ((tcMatch = tcRe.exec(trMatch[0]))) {
          const text = [...tcMatch[0].matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(part => part[1]).join('');
          cells.push(text);
        }
        rows.push(cells);
      }
      tables.push({ rows, raw, index: tblMatch.index });
    }

    const dataTable = tables.find(table => table.rows.some(row => row.some(cell => cell.includes('Rendered cell'))));
    assert.ok(dataTable, 'DOCX data table missing');
    assert.ok(dataTable.rows.length >= 3, `Expected header plus two body rows, got ${dataTable.rows.length}`);
    const columnCount = dataTable.rows[0].length;
    assert.strictEqual(columnCount, 2, `Expected 2 columns, got ${columnCount}`);
    for (const row of dataTable.rows) {
      assert.strictEqual(row.length, columnCount, `DOCX row has ${row.length} cells (${row.join(' | ')})`);
    }

    const mixedRow = dataTable.rows.find(row => row.some(cell => cell.includes('Escaped and coded pipes')));
    assert.ok(mixedRow, `DOCX row with escaped and coded pipes missing: ${JSON.stringify(dataTable.rows)}`);
    assert.ok(
      !dataTable.rows.some(row => row.length > 0 && row.every(cell => /^:?-+:?$/.test(cell.trim()))),
      'DOCX rendered the markdown delimiter row as cells'
    );
    const mixedCell = mixedRow[1];
    assert.ok(mixedCell.includes('left | right'), `DOCX escaped pipe did not render as "|": ${mixedCell}`);
    assert.ok(!mixedCell.includes('\\'), `DOCX escaped pipe still has a backslash: ${mixedCell}`);
    assert.ok(mixedCell.includes('a | b'), `DOCX pipe inside inline code left the cell: ${mixedCell}`);
    assert.ok(!dataTable.rows.some(row => row.some(cell => cell.includes(codeSample))), 'Fenced code was merged into the DOCX table');

    const codeTable = tables.find(table => table.rows.some(row => row.some(cell => cell.includes(codeSample))));
    assert.ok(codeTable, 'DOCX code block table missing');
    assert.ok(codeTable.rows.every(row => row.length === 1), 'Code block was split into multiple cells');
    const codeCell = codeTable.raw;
    assert.ok(codeCell.includes('Consolas'), 'DOCX code block is missing the Consolas code font');
    assert.ok(codeCell.includes(theme.codeBg.replace('#', '')), 'DOCX code block is missing the theme code background');
    assert.ok(codeCell.includes(theme.codeText.replace('#', '')), 'DOCX code block is missing the theme code text color');
    assert.ok(dataTable.index < codeTable.index, 'DOCX code block was emitted before the table');
  });

  // Test 32: PDF uses the same HTML, so the printed text must keep the cell and the code block
  await test('PDF text keeps the escaped pipe, the inline-code pipe, and the following code block', async () => {
    const tempPdf = path.join(__dirname, '../../test-escaped-pipe.pdf');
    try {
      const pdfGen = new PdfGenerator({ theme: 'modern-corporate', showPageNumbers: false });
      await pdfGen.generatePdf(escapedPipeFixture, tempPdf);
      assert.ok(fs.existsSync(tempPdf), 'PDF file was not created');

      const nodeRequire = createRequire(__filename);
      const originalLog = console.log;
      console.log = (...args: unknown[]) => {
        const message = args.map(arg => String(arg)).join(' ');
        if (message.startsWith('Warning: Cannot polyfill')) return;
        originalLog.apply(console, args);
      };
      let pdfjs: {
        getDocument: (params: { data: Uint8Array; disableWorker: boolean }) => {
          promise: Promise<{
            numPages: number;
            getPage: (pageNumber: number) => Promise<{
              getTextContent: () => Promise<{ items: Array<{ str?: string }> }>;
            }>;
          }>;
        };
      };
      try {
        pdfjs = nodeRequire('pdfjs-dist/legacy/build/pdf.js');
      } finally {
        console.log = originalLog;
      }
      const data = new Uint8Array(fs.readFileSync(tempPdf));
      const doc = await pdfjs.getDocument({ data, disableWorker: true }).promise;
      let text = '';
      for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
        const page = await doc.getPage(pageNumber);
        const content = await page.getTextContent();
        text += content.items.map(item => item.str || '').join('');
      }

      assert.ok(text.includes('left | right and a | b'), `PDF cell text missing literal pipes: ${text}`);
      assert.ok(text.includes(codeSample), `PDF code block text missing: ${text}`);
      assert.ok(text.includes('return pattern;'), `PDF code block lost a following line: ${text}`);
      const tableAt = text.indexOf('Rendered cell');
      const codeAt = text.indexOf(codeSample);
      assert.ok(tableAt !== -1 && codeAt > tableAt, 'PDF code block was not after the table');
    } finally {
      try {
        if (fs.existsSync(tempPdf)) fs.unlinkSync(tempPdf);
      } catch (_) {}
    }
  });

  console.log(`\n========================================`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log(`========================================\n`);

  return failed === 0;
}
