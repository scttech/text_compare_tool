<p align="center">
  <img src="images/text_compare_logo.png" alt="Text Compare" width="600">
</p>

# File Compare

**[Live Demo](https://scttech.github.io/text_compare_tool/)** — try it in your browser, no download required.

Sometimes I need to compare files. I have various tools that I can do this with, some fancy and some straight forward. 

For example... once in a while, I have to incorporate changes that were done directly on a server instead of properly promoted through source control.

I wanted to be able to simply compare the files to see what changes might be missing and I was missing licensing on my work machine for some of my favorite tools to do comparisons.  So, instead of jumping through the hoops to get the licensing and have the tools installed. I decided to put together a simple web based version that I could use to get the job done.


## How it works

This uses a Longest Common Subsequence (LCS) diff.

## Project layout

* `source_compare.html` — Main web page
* `css/stylesheet.css` - CSS styles
* `js/diff-core.js` — Comparison logic, no dependencies on HTML elements
* `js/script.js` — The UI, built on top of `diff-core.js`
* `tests/` — Unit tests
* `samples/` — Sample before/after file pairs for trying out the tool

## Trying it out

`samples/` has `-original` / `-modified` pairs in C, Python, Perl, and plain text
(e.g. `hello-original.c` / `hello-modified.c`). 

Load one side into each pane of
`source_compare.html` to see a mix of insertions, deletions, and modified lines.

## Screenshots

<img src="images/open.png" width="600" alt="Initial view of the compare page"><br>
The initial view before any files are loaded.

<img src="images/c_compare.png" width="600" alt="Comparison of two C files"><br>
Comparing `hello-original.c` and `hello-modified.c`, showing added, removed, and unchanged lines.

<img src="images/python_compare.png" width="600" alt="Comparison of two Python files with ignore options enabled"><br>
Comparing `fizzbuzz-original.py` and `fizzbuzz-modified.py` with *ignore whitespace* and *ignore case* enabled.

## Testing

Unit tests use [QUnit](https://qunitjs.com) (vendored under `tests/vendor/`, so no
network or install is needed).

To run them, open `tests/tests.html` in a browser. The page reports every spec,
covering the individual functions plus end-to-end examples of comparing small
source files (identical files, single-line edits, insertions/deletions, and the
*ignore whitespace* / *ignore case* options).

