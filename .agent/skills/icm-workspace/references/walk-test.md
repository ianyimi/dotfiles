# Walk Test — Cold-Read Validation

Walk the finished workspace cold, as an agent with no memory of building it. Run every
item; a form-specific extra test (noted in that form's section of `references/forms.md`,
when one exists) runs in addition to these eight, never instead of them.

1. **Entry.** Open the root. Can you answer *where am I* and *where do I go for the
   current task* within the entry file plus at most two more reads?
2. **Contract.** Pick any working folder. Does its contract name exact input paths, the
   job, the output, and the check?
3. **Status from disk.** Can you state status purely from what exists on disk, including
   any `check.md` verdicts? No external state file, no memory of the conversation.
4. **Routing stays empty.** Is any routing file (`AGENTS.md`, a `CONTEXT.md`) carrying
   content instead of pointers? Move the content to a shelf; leave a pointer.
5. **One home per fact.** Is any fact stored in two places? Pick one home; link from the
   other.
6. **Links resolve.** Run the harness's broken-link doctor check (or, with none
   available, follow every link and contract input path you can reach by hand). After a
   restructure, it shows every link and contract input inside the tree still resolves;
   consumers outside the tree are the owner's list from restructure step 4.
7. **Token budget.** Does one contract plus its inputs stay under about 8,000 tokens?
8. **Explained breaks.** Is every broken invariant explained where it breaks — not left
   for the next reader to rediscover?
