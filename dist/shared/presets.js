export const MOOC_PRESETS = [
    {
        id: 'py-adjacent-peaks',
        title: 'Count Local Peaks',
        courseTag: 'Python • Loops & Bounds',
        language: 'python',
        difficulty: 'Beginner',
        problemStatement: 'Write a function `count_peaks(readings)` that counts how many elements in a list are strictly greater than both their left and right neighbors. First and last elements cannot be peaks. For `[1, 5, 2, 6, 8]`, it should print `Peaks found: 1`.',
        brokenCode: `def count_peaks(readings):
    peaks = 0
    for i in range(len(readings)):
        if readings[i] > readings[i - 1] and readings[i] > readings[i + 1]:
            peaks += 1
    return peaks

sample = [1, 5, 2, 6, 8]
print("Peaks found:", count_peaks(sample))`,
        initialErrorLog: `Traceback (most recent call last):
  File "solution.py", line 9, in <module>
    print("Peaks found:", count_peaks(sample))
  File "solution.py", line 4, in count_peaks
    if readings[i] > readings[i - 1] and readings[i] > readings[i + 1]:
IndexError: list index out of range`,
        expectedOutputSummary: 'Peaks found: 1',
        demoDiagnosis: {
            bugCategory: 'Loop Boundary / Index Out of Range',
            rootCauseSummary: 'The loop iterates over all indices 0 through len(readings) - 1. At i = len(readings) - 1, readings[i + 1] accesses past the end of the list, raising IndexError. Additionally, at i = 0, readings[i - 1] wraps around to the last element in Python instead of skipping edge elements.',
            suspectedLines: [3, 4],
            executionMismatch: 'At the first and last indices, there is no valid left or right neighbor, yet the loop still evaluates both neighbor lookups.',
            conceptGap: 'Loop bounds for neighbor comparisons & Python negative indexing',
            socraticMilestones: [
                'Connect the IndexError on line 4 to what `i + 1` evaluates to on the final iteration.',
                'Notice what happens when `i` is 0 and Python evaluates `readings[i - 1]`.',
                'Determine which indices actually have both a left and a right neighbor.',
                'Adjust the loop range boundaries so edge elements are excluded.',
            ],
        },
        demoHints: {
            level1: 'Look closely at line 3 and line 4. Which specific values of `i` cause `readings[i + 1]` to step outside the list?',
            level2: 'Trace `sample` (length 5): `i` takes values 0, 1, 2, 3, 4. When `i` reaches 4, what index does `i + 1` ask for—and what happens when `i` is 0 with `i - 1`?',
            level3: 'A peak needs both a left neighbor and a right neighbor. Think about the very first and very last positions in the list—should the loop visit them at all?',
        },
        demoSolutionCheck: {
            mustNotContainPatterns: ['IndexError'],
            expectedStdoutIncludes: 'Peaks found: 1',
        },
    },
    {
        id: 'py-mutate-while-loop',
        title: 'Filter Quiz Scores',
        courseTag: 'Python • Mutability & Iteration',
        language: 'python',
        difficulty: 'Intermediate',
        problemStatement: 'Given a list of quiz scores, remove all scores strictly below 60 and print the passing list. For `[85, 42, 30, 76, 55, 91]`, the output should be `Passing: [85, 76, 91]`.',
        brokenCode: `def keep_passing(scores):
    for score in scores:
        if score < 60:
            scores.remove(score)
    return scores

quiz = [85, 42, 30, 76, 55, 91]
print("Passing:", keep_passing(quiz))`,
        initialErrorLog: `Output mismatch (Silent Logical Bug):
Expected: Passing: [85, 76, 91]
Actual:   Passing: [85, 30, 76, 91]`,
        expectedOutputSummary: 'Passing: [85, 76, 91]',
        demoDiagnosis: {
            bugCategory: 'Mutating a Collection While Iterating',
            rootCauseSummary: 'Calling scores.remove(score) shifts all subsequent elements one index to the left while the for-loop internal index counter advances forward, causing the element right after a removed item (30 after 42) to be skipped.',
            suspectedLines: [2, 3, 4],
            executionMismatch: 'When 42 at index 1 is removed, 30 shifts into index 1, and the iterator moves to index 2 (76), skipping 30.',
            conceptGap: 'Iterator index shifting during in-place list mutation',
            socraticMilestones: [
                'Observe which specific failing number survived in the actual output (`30`).',
                'Trace the list indices step-by-step right after `42` is removed.',
                'Realize why modifying a list while iterating over that exact same list shifts elements under the iterator.',
                'Consider building a new filtered collection or iterating over a separate copy instead of mutating in place.',
            ],
        },
        demoHints: {
            level1: 'Notice that `42` and `55` were removed, yet `30` stayed in the list. What is special about where `30` sits relative to `42`?',
            level2: 'Python tracks a hidden position counter (0, 1, 2...) during a `for` loop. After index 1 (`42`) is deleted, what value shifts into index 1, and where does the loop move next?',
            level3: 'Mutating a list while looping over it changes element positions mid-flight. How could you collect or filter passing scores without changing the list you are currently walking through?',
        },
        demoSolutionCheck: {
            mustNotContainPatterns: ['[85, 30'],
            expectedStdoutIncludes: 'Passing: [85, 76, 91]',
        },
    },
    {
        id: 'js-cart-discount',
        title: 'Cart Discount',
        courseTag: 'JavaScript • Types & Coercion',
        language: 'javascript',
        difficulty: 'Beginner',
        problemStatement: 'Compute the total price of cart items (given as string prices from form inputs) plus a flat shipping fee, then apply a 10% discount. For `[{price: "25"}, {price: "15"}]` and shipping `10`, print `Final Total: 45`.',
        brokenCode: `function calculateTotal(items, shipping) {
  let subtotal = 0;
  for (let i = 0; i < items.length; i++) {
    subtotal += items[i].price;
  }
  const beforeDiscount = subtotal + shipping;
  return beforeDiscount * 0.9;
}

const cart = [{ name: "Book", price: "25" }, { name: "Pen", price: "15" }];
console.log("Final Total:", calculateTotal(cart, 10));`,
        initialErrorLog: `Output mismatch (Type Coercion Bug):
Expected: Final Total: 45
Actual:   Final Total: 226359`,
        expectedOutputSummary: 'Final Total: 45',
        demoDiagnosis: {
            bugCategory: 'Implicit String Concatenation / Type Coercion',
            rootCauseSummary: 'Each item price is a string ("25", "15"). In JavaScript, `subtotal += items[i].price` converts `0` into `"0"`, concatenating `"02515"` and then `"0251510"`, which `* 0.9` coerces back to number 251510 * 0.9 = 226359.',
            suspectedLines: [4, 6, 10],
            executionMismatch: 'The `+` operator performs string concatenation whenever either operand is a string, turning arithmetic summation into digit-string joining.',
            conceptGap: 'JavaScript `+` operator overloading & explicit numeric parsing',
            socraticMilestones: [
                'Look at the giant number `226359` — notice the digits `25`, `15`, and `10` inside it before multiplying by `0.9`.',
                'Check the actual data type of `items[i].price` on line 10.',
                'Trace what `0 + "25"` evaluates to in JavaScript.',
                'Ensure prices are converted to numbers before adding them to `subtotal`.',
            ],
        },
        demoHints: {
            level1: 'Divide `226359` by `0.9` in your head (`251510`). Do those digits look suspiciously familiar compared to `25`, `15`, and `10`?',
            level2: 'Inspect line 10 carefully: what data type is `"25"`? What does JavaScript do when you use `+` between a number and a string?',
            level3: 'Because form inputs arrive as strings, `+=` glued text together instead of doing math. What built-in way turns string inputs into numeric values before addition?',
        },
        demoSolutionCheck: {
            mustNotContainPatterns: ['226359'],
            expectedStdoutIncludes: 'Final Total: 45',
        },
    },
    {
        id: 'java-grade-average',
        title: 'Exact Grade Average',
        courseTag: 'Java • Numeric Types & Division',
        language: 'java',
        difficulty: 'Beginner',
        problemStatement: 'Compute the exact floating-point average of an integer array of exam scores using Java. For `{80, 85, 82, 83}`, print `Average: 82.5`.',
        brokenCode: `import java.util.Arrays;

public class Main {
    public static double average(int[] scores) {
        int sum = 0;
        for (int s : scores) {
            sum += s;
        }
        return sum / scores.length;
    }

    public static void main(String[] args) {
        int[] grades = {80, 85, 82, 83};
        System.out.println("Average: " + average(grades));
    }
}`,
        initialErrorLog: `Output mismatch (Integer Division Bug):
Expected: Average: 82.5
Actual:   Average: 82.0`,
        expectedOutputSummary: 'Average: 82.5',
        demoDiagnosis: {
            bugCategory: 'Integer Division Truncation',
            rootCauseSummary: 'Both `sum` (330) and `scores.length` (4) are `int`, so `sum / scores.length` performs integer division in Java, truncating 82.5 to 82 before widening the result to `double` 82.0.',
            suspectedLines: [4, 9],
            executionMismatch: 'Division completes using integer arithmetic (330 / 4 == 82) before the method return type converts it to double.',
            conceptGap: 'Java integer division vs floating-point promotion',
            socraticMilestones: [
                'Notice that `82.0` has a `.0` fractional part—it was computed as a whole number first.',
                'Check the types of both operands on line 9 (`sum` and `scores.length`).',
                'Understand when Java converts an `int` to a `double` relative to the `/` operator.',
                'Ensure at least one operand in the division is floating-point before dividing.',
            ],
        },
        demoHints: {
            level1: 'Check line 9. Even though `average` returns `double`, what types are `sum` and `scores.length` when `/` runs?',
            level2: 'With `{80, 85, 82, 83}`, `sum` is `330` and `scores.length` is `4`. What does `int / int` evaluate to in Java before `return` runs?',
            level3: 'In Java, dividing two integers always discards the remainder first. How do you make Java perform floating-point division instead of integer division?',
        },
        demoSolutionCheck: {
            mustNotContainPatterns: ['82.0'],
            expectedStdoutIncludes: 'Average: 82.5',
        },
    },
    {
        id: 'c-temp-converter',
        title: 'Celsius to Fahrenheit',
        courseTag: 'C • Integer Division & Expressions',
        language: 'c',
        difficulty: 'Beginner',
        problemStatement: 'Convert Celsius temperatures to Fahrenheit in C using `F = (9/5) * C + 32`. For `25.0`°C, print `Fahrenheit: 77.0`.',
        brokenCode: `#include <stdio.h>

double to_fahrenheit(double celsius) {
    return (9 / 5) * celsius + 32;
}

int main(void) {
    printf("Fahrenheit: %.1f\\n", to_fahrenheit(25.0));
    return 0;
}`,
        initialErrorLog: `Output mismatch (Arithmetic Truncation):
Expected: Fahrenheit: 77.0
Actual:   Fahrenheit: 57.0`,
        expectedOutputSummary: 'Fahrenheit: 77.0',
        demoDiagnosis: {
            bugCategory: 'Integer Literal Division in Expression',
            rootCauseSummary: 'In C, `(9 / 5)` divides two `int` literals, evaluating to `1` instead of `1.8`, so `1 * 25.0 + 32` produces `57.0` instead of `77.0`.',
            suspectedLines: [4],
            executionMismatch: 'Parentheses force `9 / 5` to evaluate as integer division (1) before multiplying by `celsius`.',
            conceptGap: 'C integer vs floating-point arithmetic promotion',
            socraticMilestones: [
                'Compare `57.0` to `25.0 + 32` — notice what factor `celsius` was actually multiplied by.',
                'Evaluate the sub-expression `(9 / 5)` on line 4 using C type rules.',
                'Recognize that `9` and `5` are integer constants in C.',
                'Make the division use floating-point arithmetic so the fraction 1.8 is preserved.',
            ],
        },
        demoHints: {
            level1: 'Notice that `25.0 + 32` equals `57.0`. That means `(9 / 5)` behaved as `1` instead of `1.8`!',
            level2: 'Look at the two numbers inside `(9 / 5)` on line 4. What C data type are `9` and `5`?',
            level3: 'In C, dividing two integer literals truncates the decimal part. What changes when at least one operand in a division is a floating-point value?',
        },
        demoSolutionCheck: {
            mustNotContainPatterns: ['57.0'],
            expectedStdoutIncludes: 'Fahrenheit: 77.0',
        },
    },
    {
        id: 'cpp-vector-reference',
        title: 'Scale Vector In-Place',
        courseTag: 'C++ • References & STL Vectors',
        language: 'cpp',
        difficulty: 'Intermediate',
        problemStatement: 'Write a C++ function `doubleAll` that doubles every integer in a `std::vector<int>` in place so `main` prints `4 8 12`.',
        brokenCode: `#include <iostream>
#include <vector>

void doubleAll(std::vector<int> nums) {
    for (int& n : nums) {
        n *= 2;
    }
}

int main() {
    std::vector<int> values = {2, 4, 6};
    doubleAll(values);
    for (size_t i = 0; i < values.size(); ++i) {
        std::cout << values[i] << (i + 1 < values.size() ? " " : "\\n");
    }
    return 0;
}`,
        initialErrorLog: `Output mismatch (Pass-by-Value Bug):
Expected: 4 8 12
Actual:   2 4 6`,
        expectedOutputSummary: '4 8 12',
        demoDiagnosis: {
            bugCategory: 'Pass-by-Value Copying Instead of Reference',
            rootCauseSummary: '`doubleAll` accepts `std::vector<int> nums` by value, creating an independent copy of `values`. The range-based loop doubles the copy, leaving `values` in `main` untouched.',
            suspectedLines: [4, 12],
            executionMismatch: 'Mutations inside `doubleAll` apply to the local parameter copy and vanish when `doubleAll` returns.',
            conceptGap: 'C++ pass-by-value vs pass-by-reference parameters',
            socraticMilestones: [
                'Observe that `int& n` inside the loop works properly—yet `values` in `main` never changed.',
                'Inspect the function parameter signature on line 4.',
                'Trace whether `nums` and `values` refer to the same vector in memory or two separate vectors.',
                'Modify the parameter passing mode so `doubleAll` aliases the caller vector.',
            ],
        },
        demoHints: {
            level1: 'Inside `doubleAll`, `for (int& n : nums)` actually modifies `nums`. So why does `main` still print `2 4 6`?',
            level2: 'Look at line 4 (`void doubleAll(std::vector<int> nums)`). When `values` is passed on line 12, does `doubleAll` receive the original vector or a copy?',
            level3: 'By default, C++ passes objects by value (making a copy). How do you pass a parameter by reference in C++ so changes affect the caller’s vector?',
        },
        demoSolutionCheck: {
            mustNotContainPatterns: ['2 4 6'],
            expectedStdoutIncludes: '4 8 12',
        },
    },
    {
        id: 'html-counter-dom',
        title: 'Interactive Click Counter',
        courseTag: 'HTML + JS • DOM & Event Types',
        language: 'html',
        difficulty: 'Beginner',
        problemStatement: 'Build an HTML + JS widget where clicking "Increment" increases the displayed count from `0` to `1`, `2`, `3` (and logs `Count: 1` etc.). Currently clicking produces `01`, `011`.',
        brokenCode: `<!doctype html>
<html>
<head>
  <style>
    body { font-family: system-ui, sans-serif; padding: 16px; }
    button { padding: 8px 14px; cursor: pointer; }
  </style>
</head>
<body>
  <p>Count: <strong id="count">0</strong></p>
  <button id="btn">Increment</button>

  <script>
    const el = document.getElementById("count");
    document.getElementById("btn").addEventListener("click", () => {
      const next = el.textContent + 1;
      el.textContent = next;
      console.log("Count:", next);
    });
  </script>
</body>
</html>`,
        initialErrorLog: `DOM / Console Bug:
Clicking "Increment" logs:
Count: 01
Count: 011`,
        expectedOutputSummary: 'Count: 1 (numeric increment)',
        demoDiagnosis: {
            bugCategory: 'DOM Text String Concatenation',
            rootCauseSummary: '`el.textContent` returns a string (`"0"`). Adding `+ 1` concatenates `"0" + 1` into `"01"` instead of adding numerically.',
            suspectedLines: [16],
            executionMismatch: 'Reading state from DOM `textContent` yields a string, causing `+ 1` to append `"1"` as characters.',
            conceptGap: 'DOM text properties always return strings; numeric conversion needed',
            socraticMilestones: [
                'Look at the pattern `0` → `01` → `011`. Why is `1` being glued onto the end instead of added?',
                'Check what JavaScript data type `el.textContent` returns on line 16.',
                'Trace what `string + number` does in JavaScript.',
                'Convert the current text to an integer (or store a numeric state variable) before adding 1.',
            ],
        },
        demoHints: {
            level1: 'Look closely at line 16: `0` turned into `01`, then `011`. That is text concatenation, not arithmetic.',
            level2: 'What JavaScript type does `el.textContent` give you when `<strong>0</strong>` is read?',
            level3: 'DOM text is always a string. Either parse it into a number before adding `1`, or maintain a numeric counter variable.',
        },
        demoSolutionCheck: {
            mustNotContainPatterns: ['01'],
            expectedStdoutIncludes: 'Count: 1',
        },
    },
    {
        id: 'css-card-layout',
        title: 'Button Row & Card Width',
        courseTag: 'CSS • Units & Flex Alignment',
        language: 'css',
        difficulty: 'Beginner',
        problemStatement: 'Fix the CSS so `.card` has a clean `320px` max width and `.actions` aligns the two buttons horizontally with a `12px` gap.',
        brokenCode: `.card {
  max-width: 320;
  padding: 16px;
  border: 1px solid #d6d3d1;
  border-radius: 8px;
  background: #ffffff;
  font-family: system-ui, sans-serif;
}

.actions {
  display: block;
  gap: 12px;
  margin-top: 12px;
}`,
        previewHtml: `<div class="card">
  <h3 style="margin:0 0 6px 0;font-size:15px;">Course Checkpoint</h3>
  <p style="margin:0;font-size:13px;color:#57534e;">Complete the module quiz before Friday.</p>
  <div class="actions">
    <button style="padding:6px 12px;">Review Notes</button>
    <button style="padding:6px 12px;background:#1c1917;color:#fff;border:0;border-radius:4px;">Start Quiz</button>
  </div>
</div>`,
        initialErrorLog: `CSS Layout Issues:
1. max-width: 320 is ignored by browsers (missing length unit).
2. gap: 12px on .actions has no effect because display is block.`,
        expectedOutputSummary: 'Card max-width 320px & flex button row with 12px gap',
        demoDiagnosis: {
            bugCategory: 'Missing CSS Length Unit & Non-Flex Container for Gap',
            rootCauseSummary: '`max-width: 320` is invalid CSS without a unit (such as `px`), so browsers drop the declaration. Additionally, `gap` has no effect on a `display: block` container—`.actions` needs `display: flex` (or `grid`).',
            suspectedLines: [2, 11, 12],
            executionMismatch: 'Browsers ignore unitless non-zero lengths on `max-width` and ignore `gap` on standard block flow containers.',
            conceptGap: 'CSS length units & flex/grid formatting context for `gap`',
            socraticMilestones: [
                'Inspect line 2: why would the browser discard `max-width: 320`?',
                'Inspect lines 11–12: which CSS layout modes actually support the `gap` property?',
                'Notice how both rules fail silently in CSS when prerequisites are missing.',
                'Add the length unit to `max-width` and switch `.actions` to a flex layout.',
            ],
        },
        demoHints: {
            level1: 'Check lines 2 and 11–12. CSS fails silently when a value or layout prerequisite is missing.',
            level2: 'In CSS, non-zero lengths like `320` require a unit (unlike `0`), and `gap` only works inside specific layout modes.',
            level3: 'Look up what `display` mode activates `gap` for a horizontal button row, and ensure every non-zero dimension specifies its unit.',
        },
        demoSolutionCheck: {
            mustNotContainPatterns: ['ignored', 'invalid'],
            expectedStdoutIncludes: 'CSS validated',
        },
    },
];
