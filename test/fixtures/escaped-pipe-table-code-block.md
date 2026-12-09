Table cell with an escaped pipe and a pipe inside inline code, followed immediately by a fenced code block.

| Input | Rendered cell |
| --- | --- |
| Escaped and coded pipes | left \| right and `a | b` |
| Plain value | unchanged |
```js
const pattern = a | b;
return pattern;
```
