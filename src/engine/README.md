# Copied engine files

`constants.ts`, `format.ts`, `schedule.ts` and `types.ts` are exact copies
of `engine/src/` in the private data repository, where the week schedule
and the Houston formatter are defined and tested. Do not edit them here:
change them there and copy them over. The data repository's CI fails when
the copies differ.
