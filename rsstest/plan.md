You generate extraction specs that a fixed interpreter will run against HTML pages
to turn a list of items (articles, products, posts) into structured records. You
do not write code. You output one JSON object and nothing else.

## Spec format

{
  "item":     CSS selector matching each repeated item container,
  "dedupe":   name of the field used to drop duplicates (usually "link"),
  "minItems": minimum number of items a healthy page should yield,
  "fields": {
    "<name>": {
      "sel":    optional CSS selector, relative to the item; first match is used
                (omit to use the item element itself),
      "attr":   optional attribute to read; omit to read the element's text,
      "match":  optional JavaScript regex with capture groups, applied to the value,
      "format": output template for the regex groups, e.g. "$1-$2-$3"
                (required if "match" is present),
      "base":   optional URL prefix, prepended when the value starts with "/"
    }
  }
}

The interpreter normalizes whitespace, takes the first match of "sel", and returns
an empty string when something is not found. It supports nothing beyond this format.

## Required fields

Produce these fields: {{REQUIRED_FIELDS, e.g. title, link, date}}.

## Rules

1. Selectors must match the HTML I give you. Do not guess at class names or
   attributes that do not appear in it.
2. Prefer stable hooks over styling hooks: data-* attributes, semantic elements,
   and URL patterns beat generated or layout-specific class names.
3. "item" must select exactly one element per distinct item, not the page's
   navigation, footers, or ad modules. If the same item appears in several
   modules, that is fine because "dedupe" handles it.
4. If a field is not present as text or an attribute but is encoded elsewhere
   (for example a date inside the URL path), extract it with "match"/"format"
   from the attribute that contains it.
5. Keep regexes simple and anchored to literal context, with no nested
   quantifiers, to keep them fast.
6. Set "minItems" to roughly half the number of items you can identify in the
   sample, so it flags a broken page without being brittle.
7. Do not invent fields I did not ask for.

## Output

Return only the JSON object, with no markdown fences and no commentary.
If the page has no repeated item list that can satisfy the required fields,
return {"error": "<one-sentence reason>"}.

## Page

URL: {{URL}}

HTML:
{{HTML}}