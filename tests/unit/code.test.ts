import { describe, expect, it } from 'vitest';
import { asBlock, codeLanguage } from '../../src/shared/code.ts';

const CODE: [string, string][] = [
  ['python', 'import numpy as np\n\ndef softmax(x):\n    e = np.exp(x - x.max())\n    return e / e.sum()'],
  ['python', 'for i in range(10):\n    print(i)'],
  ['python', '# Split the text\nclass Splitter:\n    def __init__(self, size):\n        self.size = size'],
  ['python', 'from torch import nn'],
  ['python', 'scores = model.predict(X_test)\nprint(scores.mean())'],
  ['python', '@dataclass\nclass Point:\n    x: int\n    y: int'],
  ['javascript', 'const add = (a, b) => a + b;\nconsole.log(add(1, 2));'],
  ['javascript', "import fs from 'node:fs';\nexport function read(p) {\n  return fs.readFileSync(p);\n}"],
  ['typescript', 'interface User { name: string }\nconst find = (id: number): User | undefined => users[id];'],
  ['sql', 'SELECT name, COUNT(*)\nFROM users\nWHERE age > 30\nGROUP BY name;'],
  ['json', '{\n  "model": "small",\n  "layers": 4\n}'],
  ['bash', 'pip install torch\npython train.py --epochs 3'],
  ['bash', '#!/bin/bash\nset -e\necho "hi"'],
  ['bash', 'docker run -p 8080:80 app'],
  ['yaml', 'services:\n  web:\n    image: nginx\n    ports:\n      - "80:80"'],
  ['dockerfile', 'FROM python:3.13\nWORKDIR /app\nCOPY . .\nRUN pip install -r requirements.txt\nCMD ["python", "main.py"]'],
  ['java', 'public class Main {\n  public static void main(String[] args) {\n    System.out.println("hi");\n  }\n}'],
  ['cpp', '#include <vector>\nint main() {\n  std::vector<int> v;\n  return 0;\n}'],
  ['rust', 'fn main() {\n    let mut x = 5;\n    println!("{}", x);\n}'],
  ['go', 'package main\n\nfunc main() {\n\tx := 5\n\tfmt.Println(x)\n}'],
  ['html', '<div class="card">\n  <p>Hello</p>\n</div>'],
  ['css', '.card {\n  color: red;\n  padding: 4px;\n}'],
];
const PROSE = [
  'Retrieval helps a model answer from your own files.\nIt finds the closest pieces first.',
  'Import the data from the file, then return to this page.\nFor each part, print the result.',
  '# Chunking\n\nOverlap keeps context. See [[RAG]].\n\n- small pieces\n- large pieces',
  '# Notes\n- [ ] read the paper\n- [x] write the summary',
  'Select the best model from the list where you can.',
  'Precision: how many found are right\nRecall: how many right are found',
  'Meeting notes:\nAnna: we should test this (soon)\nBen: agreed; next week',
  'https://example.com/a?b=c',
  'hello', '', '   \n  ',
  'The loss is L = -sum(y * log(p)).\nIt falls when p grows.',
  'Already written:\n```python\nprint(1)\n```',
  '1. First step\n2. Second step\n3. Third step',
  '| a | b |\n|---|---|\n| 1 | 2 |',
  'from the start we knew this\nwith the right data it works',
];

describe('code that is pasted', () => {
  it.each(CODE)('knows %s', (language, text) => expect(codeLanguage(text)).toBe(language));
  it.each(PROSE)('leaves writing alone: %j', (text) => expect(codeLanguage(text)).toBeNull());
  it('is quick on a very long text', () => {
    const from = performance.now();
    codeLanguage('word '.repeat(200_000)); codeLanguage(('x = y(' + 'a'.repeat(200) + ')\n').repeat(20_000));
    expect(performance.now() - from).toBeLessThan(300);
  });
  it('becomes a block without the indent it came with', () => {
    expect(asBlock('    if x:\r\n        go()\r\n\r\n', 'python')).toBe('```python\nif x:\n    go()\n```');
    expect(asBlock('a = "```"', '')).toBe('````\na = "```"\n````');
  });
});
