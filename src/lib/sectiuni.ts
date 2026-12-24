/** Citirea secțiunilor din fișierele de persoane și locuri (## Secțiune, ### intrare, **titlu**). */

export interface Intrare { title: string; description: string; link?: string }

export function parseSections(body: string): Record<string, string> {
  const sections: Record<string, string> = {};
  for (const part of body.split(/^## /gm).slice(1)) {
    const firstNewline = part.indexOf('\n');
    if (firstNewline > 0) sections[part.substring(0, firstNewline).trim()] = part.substring(firstNewline + 1).trim();
  }
  return sections;
}

// Helper to parse timeline entries
export function parseTimeline(content: string) {
  const entries: Array<{ title: string; description: string; link?: string }> = [];
  const entryRegex = /### (.+?)\n([\s\S]*?)(?=\n### |$)/g;
  let match;
  while ((match = entryRegex.exec(content)) !== null) {
    const rawTitle = match[1].trim();
    const description = match[2].trim();

    // Extract link from title if present
    const linkMatch = rawTitle.match(/\[([^\]]+)\]\(([^)]+)\)/);
    const cleanTitle = linkMatch ? linkMatch[1] : rawTitle;
    const link = linkMatch ? linkMatch[2] : undefined;

    entries.push({
      title: cleanTitle,
      description,
      link
    });
  }
  return entries;
}

// Helper to parse list items with bold titles
export function parseListItems(content: string) {
  const items: Array<{ title: string; description: string; link?: string }> = [];

  // First, split by ### subsections
  const subsections = content.split(/^### /gm);

  for (let i = 0; i < subsections.length; i++) {
    const subsection = subsections[i];

    // If this is a subsection (starts with a title), extract the title as the first item
    if (i > 0) {
      const firstNewline = subsection.indexOf('\n');
      if (firstNewline > 0) {
        const subsectionTitle = subsection.substring(0, firstNewline).trim();
        const subsectionContent = subsection.substring(firstNewline + 1).trim();

        // Extract link from title if present (for display, but don't use it to wrap the whole card)
        const linkMatch = subsectionTitle.match(/\[([^\]]+)\]\(([^)]+)\)/);
        const cleanTitle = linkMatch ? linkMatch[1] : subsectionTitle;
        const link = linkMatch ? linkMatch[2] : undefined;

        // Only add the subsection as an item if it doesn't have **bold** children
        // (we'll parse those separately)
        if (!subsectionContent.includes('\n**')) {
          items.push({ title: cleanTitle, description: subsectionContent, link });
        }
      }
    }

    // Now find all **bold** items in this section/subsection
    const boldItemRegex = /\*\*([^\*]+?)\*\*\n([^\n*]*(?:\n(?!\*\*)[^\n*]*)*)/g;
    let match;
    while ((match = boldItemRegex.exec(subsection)) !== null) {
      const title = match[1].trim();
      const description = match[2].trim();

      // Extract link from title if present
      const linkMatch = title.match(/\[([^\]]+)\]\(([^)]+)\)/);
      const cleanTitle = linkMatch ? linkMatch[1] : title;
      const link = linkMatch ? linkMatch[2] : undefined;

      if (cleanTitle && description) {
        items.push({ title: cleanTitle, description, link });
      }
    }
  }

  return items;
}

// Helper to parse scripture verses
export function parseVerses(content: string) {
  const verses: Array<{ ref: string; text: string }> = [];
  // Match both regular quotes and Romanian quotes („")
  const verseRegex = /\*\*(.+?)\*\* — ["""„](.+?)[""""]?$/gm;
  let match;
  while ((match = verseRegex.exec(content)) !== null) {
    verses.push({
      ref: match[1].trim(),
      text: match[2].trim().replace(/[""""]$/g, '')
    });
  }
  return verses;
}

