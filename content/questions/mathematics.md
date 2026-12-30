# phases/01-math-foundations/01-linear-algebra-intuition
## What a dot product tells you | concept | 1 | 5
Take a = (3, 4), b = (4, 3) and c = (-4, 3). Work out a·b and a·c, then the cosine of the angle between each pair. What do the two results say about direction, and where does an AI system use this?
### Answer
a·b = 3×4 + 4×3 = 24 and a·c = 3×(-4) + 4×3 = 0. All three vectors have length 5, so the cosines are 24/25 = 0.96 and 0. a and b point almost the same way. a and c are at a right angle, so neither says anything about the other. Vector search does this for every candidate: it ranks documents by the cosine, or the dot product, between their embedding and the embedding of the question. Attention does it too, between queries and keys.
### Follow-ups
- What would a cosine of -1 mean?
- When do the dot product and the cosine rank documents differently?
### Common wrong answers
- "A dot product of 0 means that one of the vectors is zero." It means they are perpendicular. Neither has to be zero.
- "A larger dot product always means a smaller angle." It also grows with the lengths, so a long vector can win while pointing elsewhere.
## Read a matrix from where it sends the axes | concept | 1 | 5
A matrix has the rows (2, -1) and (0, 3). Without a full multiplication, say where it sends (1, 0), (0, 1) and (1, 1). What do its columns mean?
### Answer
The columns are the places where the axes land. (1, 0) goes to the first column, (2, 0). (0, 1) goes to the second column, (-1, 3). Since (1, 1) is the sum of the two, it goes to the sum of the columns, (1, 3). That is the whole idea of a linear map: once you know what happens to the axes, you know what happens to every point, because every point is a mix of the axes and the mix is kept.
### Follow-ups
- Which matrix leaves every point where it is?
- How would you write a map that turns everything by 90 degrees to the left?
### Common wrong answers
- "The rows show where the axes land." That mixes up the matrix with its transpose. For this one it would send (1, 0) to (2, -1).
- "You have to multiply each point to know." One look at the columns is enough for the axes, and the rest follows by adding.
## Three vectors that only fill a plane | concept | 2 | 6
Can you reach every point in 3D by mixing (1, 0, 1), (0, 1, 1) and (2, 3, 5)? Show why, name the rank, and say what the same situation means for the columns of a feature table.
### Answer
No. The third vector is 2 × the first + 3 × the second: (2, 0, 2) + (0, 3, 3) = (2, 3, 5). It adds no new direction, so all mixes stay in one plane and the rank is 2. In a feature table it means one column can be computed exactly from the others. It brings no information, and a linear model without regularization has endless sets of weights that fit equally well, so single weights stop meaning anything. Drop the column, or add a penalty such as ridge.
### Follow-ups
- How do you find such a column among 500?
- Does a decision tree suffer from it in the same way?
### Common wrong answers
- "Three vectors always fill 3D." Only if none is a mix of the others.
- "The columns look different, so they are independent." Dependence is about mixes, not about looks or about pairs.

# phases/01-math-foundations/02-vectors-matrices-operations
## Multiply two matrices by hand | concept | 1 | 6
A has the rows (1, 2) and (3, 4). B has the rows (0, 1) and (1, 0). Work out AB and BA. What does B do in each case, and what does that teach you about order?
### Answer
Each entry is a row of the left matrix times a column of the right one. AB has the rows (2, 1) and (4, 3): B on the right swaps the columns of A. BA has the rows (3, 4) and (1, 2): B on the left swaps the rows. The results differ, so the order of a matrix product matters. In a network it is the reason why `x @ W1 @ W2` and `x @ W2 @ W1` are different models, even when both have shapes that fit.
### Follow-ups
- Name two matrices for which the order does not matter.
- What is the transpose of AB, written with the transposes of A and B?
### Common wrong answers
- "Multiply the entries at the same place." That is the elementwise product, which gives the rows (0, 2) and (3, 0).
- "AB and BA are the same, as with numbers." Only special pairs behave that way.
## What shape comes out? | concept | 2 | 5
`X` has shape (32, 10): 32 examples with 10 features. `W` has shape (10, 4). Give the shape of `X @ W`, `X.T @ X` and `X @ X.T`, say what each one holds, and say why `W @ X` fails.
### Answer
`X @ W` is (32, 4): four outputs for each example. `X.T @ X` is (10, 10): how each feature relates to each other feature, which is the covariance once the columns are centred and you divide by the count. `X @ X.T` is (32, 32): the similarity between each pair of examples, the same form as an attention score matrix. `W @ X` fails because the inner sizes, 4 and 32, are not equal. The rule: inner sizes must match, and the outer ones remain.
### Follow-ups
- Which of these gets too big for memory first when the batch grows?
- What shape must a bias have to be added to `X @ W`?
### Common wrong answers
- "`X.T @ X` compares examples." It sums over the examples, so it compares features.
- "Transpose something until it runs." It may run and compute the wrong thing.

# phases/01-math-foundations/03-matrix-transformations
## What the determinant says about a map | concept | 2 | 6
Three 2 by 2 matrices: P has the rows (2, 0) and (0, 0.5), Q has the rows (1, 2) and (2, 4), R has the rows (0, 1) and (1, 0). Work out each determinant and say what it tells you about the map. Which one can be undone?
### Answer
P: 2 × 0.5 = 1. It stretches one way and shrinks the other, and areas stay the same. Q: 1×4 - 2×2 = 0. It flattens the plane onto a line, so points that were different become equal and nothing can undo it. R: 0 - 1 = -1. Areas keep their size, and the minus sign says the plane is flipped like a mirror image. P and R can be undone, Q cannot. In general, the size of the determinant is the factor by which areas or volumes change.
### Follow-ups
- What is the determinant of two maps done one after the other?
- Why is a very small determinant a poor test for "nearly impossible to invert"?
### Common wrong answers
- "A determinant of 1 means that nothing changes." P changes shapes a lot and only keeps the area.
- "A negative determinant has no inverse." Only zero rules it out.
## Find eigenvectors without a calculator | concept | 2 | 7
A matrix has the rows (2, 1) and (1, 2). Find its eigenvalues and eigenvectors by trying simple directions. What do they tell you about the map?
### Answer
Try (1, 1): the result is (3, 3), so it is an eigenvector with eigenvalue 3. Try (1, -1): the result is (1, -1), so it is one with eigenvalue 1. The map stretches the plane by 3 along the diagonal and leaves the other diagonal alone. A check: the eigenvalues must add up to the trace, 2 + 2 = 4, and multiply to the determinant, 4 - 1 = 3. The two directions are perpendicular, which holds for every symmetric matrix. PCA uses exactly this: the eigenvectors of the covariance matrix are the directions along which the data varies.
### Follow-ups
- What does an eigenvalue of 0 mean?
- Which real 2 by 2 map has no real eigenvector at all?
### Common wrong answers
- "Every vector is an eigenvector of some value." (1, 0) goes to (2, 1), which is another direction.
- "Eigenvectors have one correct length." Any multiple works. Length 1 is only a habit.
## Why repeated multiplication explodes | debug | 3 | 7
A recurrent network multiplies its state by the same weight matrix at each of 50 steps. With one start its gradients become huge, with another they vanish. The largest eigenvalue is 1.1 in the first case and 0.9 in the second, in absolute value. Explain it with numbers and name two fixes.
### Answer
Along the main eigenvector, each step multiplies by the eigenvalue. 1.1 to the power of 50 is about 117, and 0.9 to the power of 50 is about 0.005. So a small difference from 1 becomes a factor of more than 20,000 between the two runs. The backward pass multiplies by the transpose of the matrix just as often, so gradients share the fate. Fixes: clip the gradient norm against explosions. Against vanishing, give the signal a path that is added to rather than multiplied, as LSTM gates and residual connections do, or start with an orthogonal matrix, whose eigenvalues all have size 1.
### Follow-ups
- Does clipping help against vanishing gradients?
- How do residual connections keep the factor near 1?
### Common wrong answers
- "The learning rate is too high." It changes the size of the update, not the product inside the gradient.
- "1.1 is close enough to 1." Not after 50 multiplications.

# phases/01-math-foundations/04-calculus-for-ml
## Take one gradient step by hand | concept | 1 | 6
The loss is (w - 3)², and w starts at 0. Do one step of gradient descent with a learning rate of 0.1. Then do one with a learning rate of 1. What happens in the second case if you go on?
### Answer
The gradient is 2(w - 3), which is -6 at w = 0. With 0.1 the new w is 0 + 0.6 = 0.6, and the loss falls from 9 to 5.76. With 1 the new w is 6, on the other side of the minimum at the same distance, and the loss is still 9. The next step goes back to 0, so it jumps between 0 and 6 forever. A larger rate would diverge. For this loss any rate between 0 and 1 converges, and 0.5 lands on the minimum in one step.
### Follow-ups
- Why can you not pick such a perfect rate for a real network?
- What would the loss curve look like with a rate of 1.05?
### Common wrong answers
- "The gradient is -6, so w becomes -0.6." You subtract the gradient, so w goes up.
- "A higher rate only gets there faster." Past a limit it never arrives.
## Which way does the gradient point? | concept | 2 | 6
For f(x, y) = x² + 3y, give the gradient at the point (2, 1). How fast does f grow in the direction of the gradient, and in which directions does it not change at all?
### Answer
The gradient is (2x, 3), which is (4, 3) at that point. It points in the direction of the steepest rise, and its length, 5, is how fast f grows per unit of distance in that direction. The rate in any other direction is the dot product of the gradient with a unit vector. It is 0 for (-3, 4)/5 and its opposite, so moving at a right angle to the gradient leaves f unchanged at first. Gradient descent goes the opposite way, along (-4, -3), where f falls fastest.
### Follow-ups
- Why is "steepest" only true very near the point?
- What changes if x is measured in millimetres instead of metres?
### Common wrong answers
- "The gradient points at the minimum." It points uphill from where you stand. Even its opposite rarely aims straight at the minimum.
- "The gradient is one number." It has one entry for each input.
## Zero gradient, but not the bottom | concept | 2 | 6
f(x, y) = x² - y² has a gradient of zero at the origin. Is it a minimum? How can you tell, and why does this matter more in a network with millions of weights?
### Answer
No. Along x the function rises in both directions, but along y it falls, so the origin is a saddle. The second derivatives show it: 2 along x and -2 along y, and a minimum needs all of them positive. With millions of weights, a point where every single direction curves upwards is rare, while points with a mix are common. So a flat spot in training is more often a saddle or a plateau than a bad local minimum. The noise of small batches and momentum help to move off it.
### Follow-ups
- What do the eigenvalues of the matrix of second derivatives tell you here?
- Why can training be slow near a saddle even though it is not stuck?
### Common wrong answers
- "A zero gradient means the training is done." It means that the slope is zero, nothing more.
- "Networks get stuck in bad local minima all the time." For large networks, saddles and plateaus are the more usual cause.

# phases/01-math-foundations/05-chain-rule-and-autodiff
## Backpropagate through one neuron by hand | concept | 2 | 8
A tiny model computes z = w·x + b, then a = z², then the loss L = (a - 3)². With x = 2, w = 0.5 and b = 0, do the forward pass and find the gradients of L for w and b.
### Answer
Forward: z = 1, a = 1, L = 4. Backward, one local derivative at a time: dL/da = 2(a - 3) = -4. da/dz = 2z = 2, so dL/dz = -8. dz/dw = x = 2, so dL/dw = -16. dz/db = 1, so dL/db = -8. Both are negative, so raising w or b lowers the loss. Notice that dL/dz is computed once and used twice. That sharing is why the backward pass costs about as much as the forward pass, however many weights there are.
### Follow-ups
- Check dL/dw by changing w a little. Which step size would you use?
- Which values from the forward pass must be kept in memory for this?
### Common wrong answers
- "dL/dw = -8, because w and b belong to the same neuron." The gradient for w is also multiplied by its input, x.
- "Add the local derivatives." Along a chain they are multiplied. You add only where several paths meet.

# phases/01-math-foundations/06-probability-and-distributions
## What retries buy you | estimate | 2 | 6
A tool call works 80 percent of the time, and each try is independent. An agent tries up to three times. How likely is success, and how many calls does it make on average? When does the calculation break down?
### Answer
All three tries fail with a probability of 0.2 × 0.2 × 0.2 = 0.008, so it succeeds 99.2 percent of the time. It always makes one call, a second in 20 percent of cases and a third in 4 percent, so 1.24 calls on average. Both numbers rest on independence. If the service is down, all three tries fail together, and the retries add load to a system in trouble. So wait longer between tries, add some randomness to the wait, and do not retry errors that cannot change, such as a wrong argument.
### Follow-ups
- What is the average number of calls if there is no limit?
- Ten such steps in a row must all work. How likely is that with and without retries?
### Common wrong answers
- "Three tries at 80 percent make 240 percent, so it always works." Probabilities of separate tries do not add up.
- "It makes three calls on average." It stops at the first success.
## Two guards that miss the same attacks | concept | 2 | 6
Two safety filters each miss 10 percent of attacks. A colleague says that together they miss only 1 percent. When is that right, and how bad can it be?
### Answer
1 percent is right only if the misses are independent: 0.1 × 0.1. Two filters trained on similar data tend to miss the same strange inputs. In the worst case one misses exactly what the other misses, and the pair still misses 10 percent. The truth is between the two, and the only way to know is to run both on the same set of attacks and count what gets past both. To push the number down, make the guards different in kind: for example a classifier, a rule on what tools may do, and a human approval for actions that cannot be undone.
### Follow-ups
- Both filters also block 5 percent of good requests. What happens to that number?
- How many attacks do you need in the test to trust a figure near 1 percent?
### Common wrong answers
- "Always multiply." Only for independent events.
- "Two filters miss 20 percent." That is not possible, since an attack must get past both.

# phases/01-math-foundations/07-bayes-theorem
## A 99 percent detector that is mostly wrong | estimate | 2 | 7
One prompt in 1,000 is an attack. A detector catches 99 percent of attacks and wrongly flags 2 percent of normal prompts. A prompt is flagged. How likely is it an attack? What would you do with flagged prompts?
### Answer
Picture 100,000 prompts. 100 are attacks, and 99 of them are flagged. 99,900 are normal, and 2 percent, 1,998, are flagged too. So 99 of 2,097 flags are attacks, about 4.7 percent. The detector is good, but attacks are so rare that the false alarms outnumber them 20 to 1. Do not block on this flag alone. Use it as a cheap first filter and send what it flags to a slower, more exact check. To raise the 4.7 percent, lower the false alarms: at 0.2 percent it becomes about 33 percent.
### Follow-ups
- What happens to the result on a page where one prompt in ten is an attack?
- Which two numbers would you report instead of "99 percent accurate"?
### Common wrong answers
- "99 percent." That is the chance of a flag given an attack, not the chance of an attack given a flag.
- "The detector is broken." Its rates are fine. The base rate does the damage.
## Update a belief twice | estimate | 2 | 7
You give a new prompt a 10 percent chance of being better than the old one. A small test comes out in its favour, and such a result is 4 times as likely if it really is better. A second, separate test gives the same kind of result. What do you believe after each test?
### Answer
Work with odds. 10 percent is odds of 1 to 9. Each test multiplies the odds by 4. After the first they are 4 to 9, which is 4/13, about 31 percent. After the second they are 16 to 9, which is 16/25 = 64 percent. So two good results turn a doubtful idea into a likely one, and not yet a sure one. The odds form makes it plain that evidence multiplies, and that the starting belief still counts until enough evidence has come in.
### Follow-ups
- How many such tests until you are above 95 percent?
- What if the second test used the same examples as the first?
### Common wrong answers
- "4 times 10 percent is 40 percent, and then 160 percent." You multiply odds, not probabilities.
- "One good test settles it." From 10 percent it only takes you to 31.
## One unseen word ruins the classifier | debug | 2 | 6
A naive Bayes spam filter gives a clear spam message a spam probability of exactly 0. The message holds one word that never occurred in the spam training data. What happened, and how do you fix it?
### Answer
The model multiplies the probability of each word. The unseen word has a count of 0, so its probability is 0, and one zero wipes out all other evidence. Add-one smoothing pretends that each word was seen once more. With 1,000 spam words in total and a vocabulary of 5,000, the unseen word gets 1 / 6,000 instead of 0: unlikely, but possible. Also add logarithms rather than multiply, because the product of hundreds of small numbers becomes 0 in floating point even with smoothing.
### Follow-ups
- Why is the divisor 6,000 and not 1,000?
- When is adding one too much, and what would you add instead?
### Common wrong answers
- "Ignore the word." It works as a patch, but a word seen once and a word never seen should not be worlds apart.
- "Collect more data." There will always be a new word.

# phases/01-math-foundations/08-optimization
## Read three loss curves | debug | 1 | 5
You train the same model with three learning rates. Loss A falls very slowly in a straight line. Loss B drops fast and settles low. Loss C jumps up and down and then becomes NaN. Which curve belongs to which rate, and what do you try next?
### Answer
A is too low: every step goes the right way and is too short. B is about right. C is too high: steps jump across the valley, land higher each time, and the numbers overflow. Next, search around B on a multiplying scale, for example 3 times lower and 3 times higher, not by adding small amounts. Then add a warmup, which allows a higher peak rate, and a decay, which lets the loss settle. If C appears only after a long good stretch, look for a single bad batch and clip the gradients.
### Follow-ups
- Why do you search on a multiplying scale?
- What happens to a good rate if you double the batch size?
### Common wrong answers
- "A is safest, so keep it." It may never reach the quality of B within your budget.
- "NaN means that the data is broken." It can, but a rate that is too high is the first suspect.
## One example, a small batch or everything? | tradeoff | 2 | 6
You can compute each gradient from 1 example, from 64, or from all 1,000,000. Compare the three. Why does almost everyone choose something in the middle?
### Answer
All examples give the exact gradient, but only one step per pass over the data. One example gives a million cheap steps, each very noisy, and it wastes the hardware. The noise shrinks with the square root of the batch size: going from 1 to 64 costs 64 times as much and gives 8 times less noise. A GPU changes the sums, because it handles 64 examples in nearly the time of one. So the middle is best: grow the batch until the GPU is well used, and stop when more examples no longer cut the number of steps needed.
### Follow-ups
- How do you train with a batch of 512 when only 64 fit in memory?
- Why can some noise be useful?
### Common wrong answers
- "Larger is always better, since it is more exact." You pay in full for exactness that the next step does not need.
- "The batch size only affects speed." It changes the noise, and so the learning rate that works.

# phases/01-math-foundations/09-information-theory
## The entropy of four answers | concept | 1 | 5
A model gives four options the probabilities 0.5, 0.25, 0.125 and 0.125. What is the entropy in bits? What would it be if all four were equally likely, and what does the difference mean?
### Answer
Each option costs the base-2 logarithm of 1 over its probability: 1, 2, 3 and 3 bits. The average is 0.5×1 + 0.25×2 + 0.125×3 + 0.125×3 = 1.75 bits. With equal chances it is 2 bits, the most that four options allow. Entropy measures how unsure the model is before you see the answer, so this model is a little less unsure than a blind guess. It is also the average number of yes or no questions you need to find the answer when you ask them well.
### Follow-ups
- What is the entropy when one option has probability 1?
- How could an agent use entropy to decide when to ask a person?
### Common wrong answers
- "Low entropy means that the model is right." It means that it is sure. It can be sure and wrong.
- "The average of 1, 2, 3 and 3." You must weigh each cost by its probability.

# phases/01-math-foundations/10-dimensionality-reduction
## How many components do you keep? | estimate | 2 | 6
PCA on five features gives the variances 5, 3, 1, 0.6 and 0.4. How many components keep at least 80 percent of the variance, and how many keep 95 percent? Is that the right way to choose?
### Answer
The total is 10, so the running shares are 50, 80, 90, 96 and 100 percent. Two components keep 80 percent and four keep 95. The share is a starting point, not a goal. Variance is not usefulness: a small component can hold exactly the signal that separates your classes. If the components feed a model, choose the number by the score on validation data. If they are for a chart, take two and say how much variance the chart shows.
### Follow-ups
- Describe data in which the smallest component matters most.
- What do the variances look like when PCA cannot help at all?
### Common wrong answers
- "Keep 95 percent, that is the rule." It is a habit. Here it saves one dimension out of five.
- "Three keep 95 percent." Three keep 90.
## PCA that only sees one column | debug | 2 | 6
You run PCA on customer data. The first component explains 99.9 percent of the variance, and it is almost exactly the column "income in euros". The other columns are age and number of orders. What went wrong?
### Answer
Nothing is wrong with PCA. It looks for the direction with the most variance, and income in euros varies by thousands while age varies by tens. The unit decides the result. Bring the columns to the same scale first, usually by subtracting the mean and dividing by the standard deviation, and learn both numbers from the training data only. If the columns share a unit and their sizes mean something, as with pixels, centre them and leave the scale alone.
### Follow-ups
- What if you only forget to subtract the mean?
- Which other methods depend on scale in this way?
### Common wrong answers
- "Income is simply the most important feature." In cents it would be even "more important".
- "Drop income." You lose real information to repair a unit.
## PCA, t-SNE or UMAP? | tradeoff | 2 | 6
You have 50,000 embeddings with 768 dimensions. You want to make search cheaper, and you also want a map of the topics for a presentation. Which method do you choose for each job, and what must nobody read from the map?
### Answer
For search, PCA. It is a fixed linear map, so new vectors go through the same matrix, and it keeps distances as well as a linear map of that size can. For the map, UMAP or t-SNE. They keep neighbours together and pull clusters apart, which makes a picture you can read. On such a map, do not read the distance between two clusters, their size or their density: the method distorts all three, and another random start draws another map. Check each cluster you see in the original space before you talk about it.
### Follow-ups
- How do you measure what PCA costs you in search quality?
- Why do people often run PCA to 50 dimensions before t-SNE?
### Common wrong answers
- "Use UMAP for both, it looks better." Search needs distances that hold, not pictures.
- "Two clusters are far apart on the map, so the topics are unrelated." The map does not promise that.

# phases/01-math-foundations/11-singular-value-decomposition
## Store a big matrix as two thin ones | estimate | 2 | 7
A weight matrix is 4,096 by 4,096. You replace its update by the product of a 4,096 by 16 and a 16 by 4,096 matrix. How many numbers do you save? Why can this work at all, and where is the idea used?
### Answer
The full matrix has 16,777,216 numbers. The two thin ones have 2 × 4,096 × 16 = 131,072, which is 128 times fewer. It works when the matrix is close to low rank: its singular values fall quickly, so a few directions hold most of what it does. Keeping the 16 largest singular values gives the best possible approximation of that rank. LoRA uses the idea for fine-tuning: the original weights stay fixed, and only a low-rank update is learned, because adapting a model needs far fewer directions than training it.
### Follow-ups
- What does rank 16 mean for what the update can and cannot change?
- How would you check whether rank 16 is enough?
### Common wrong answers
- "You save half." The saving grows with the size: it is the size divided by twice the rank.
- "Every matrix can be shrunk like that without loss." Pure noise has no small set of directions.
## What the singular values reveal | concept | 2 | 6
The singular values of a matrix are 12, 5 and 0.0000001. What is its rank in practice? How large is the error if you keep only the first one, and what goes wrong if you invert the matrix?
### Answer
On paper the rank is 3. In practice it is 2, because the last value is rounding noise compared with 12. If you keep only the first, the largest error in any direction is the next singular value, 5, so rank 1 is a poor copy here and rank 2 is almost perfect. The inverse divides by the singular values, so the last direction is multiplied by 10,000,000 and any noise in your data is blown up with it. Use a pseudo-inverse that treats tiny values as zero, or add a ridge penalty.
### Follow-ups
- What is the condition number of this matrix?
- How do you pick the limit below which a value counts as zero?
### Common wrong answers
- "None is zero, so everything is fine." Nearly zero hurts just as much.
- "The error is 5 out of 17." The largest error is 5, compared with a largest stretch of 12.
## What the three factors do | concept | 2 | 6
The SVD writes any matrix as a product of three. Describe in plain words what each does to a vector, in the order in which they act. How is this different from an eigendecomposition?
### Answer
A = U S Vᵀ, read from right to left. Vᵀ turns the vector, perhaps with a flip, so that the important input directions lie along the axes. S stretches each axis by a singular value that is never negative, and drops or adds dimensions if the matrix is not square. U turns the result into place in the output space. So every linear map is a turn, a stretch and another turn. An eigendecomposition uses the same directions for input and output, exists only for some square matrices, and can have negative or complex values. The SVD exists for every matrix.
### Follow-ups
- For which matrices do the two agree?
- How do you get the SVD's right directions from AᵀA?
### Common wrong answers
- "The singular values are the eigenvalues." They are the square roots of the eigenvalues of AᵀA.
- "The first factor written, U, acts first." The one next to the vector acts first.

# phases/01-math-foundations/12-tensor-operations
## Reshape is not transpose | debug | 2 | 6
A loader returns images as (height, width, channels). The model wants (channels, height, width). A colleague calls `img.reshape(3, h, w)`. The shapes fit, nothing fails, and the model performs badly. What happened?
### Answer
Reshape keeps the numbers in the order in which they lie in memory and only cuts them up differently. Red, green and blue lie next to each other for each pixel, so the first "channel" is now the first third of the picture with all colours mixed. You need to move axes: `img.transpose(2, 0, 1)` in NumPy or `permute(2, 0, 1)` in PyTorch. A small case shows it: the rows (0, 1, 2) and (3, 4, 5) reshaped to 3 by 2 give (0, 1), (2, 3), (4, 5), and transposed they give (0, 3), (1, 4), (2, 5). Look at one image after loading, and this bug is visible at once.
### Follow-ups
- Why does `view` fail after `permute` in PyTorch?
- Which test would have caught this?
### Common wrong answers
- "The shapes are right, so the data is right." Shape checks cannot see order.
- "The model will learn it anyway." It has lost the layout that convolutions depend on.
## A loss that compares everything with everything | debug | 2 | 6
Predictions have shape (64, 1) and targets have shape (64,). The code computes `((pred - target) ** 2).mean()`. There is no error, but the model learns to predict the average. Why?
### Answer
Broadcasting lines up shapes from the right. (64, 1) against (64,) becomes (64, 64): each prediction minus each target. The mean then rewards a prediction for being close to all targets at once, and the best answer to that is the average. Fix it with `pred.squeeze(1)` or `target.unsqueeze(1)`, so that both have the same shape, and assert that the shapes are equal before the loss. PyTorch's own `mse_loss` warns about this, which is a good reason to use it.
### Follow-ups
- Why is a plain `squeeze()` risky with a last batch of one example?
- Name a place where this kind of broadcasting is what you want.
### Common wrong answers
- "The learning rate is too low." The loss itself is wrong, so no rate helps.
- "Broadcasting would raise an error if the shapes did not match." It raises one only if they cannot be stretched.
## Read an einsum | concept | 2 | 6
What does `einsum("bhqd,bhkd->bhqk", Q, K)` compute? Say what each letter does, give the output shape for a batch of 2, 8 heads, 5 queries, 7 keys and 64 dimensions, and write it as a matrix product.
### Answer
Letters in both inputs and in the output, b and h, are matched up: each batch item and head by itself. q and k appear in one input each and remain, so every query meets every key. d is missing from the output, so it is multiplied and summed: a dot product. The result has shape (2, 8, 5, 7), one score for each query and key. It is the same as `Q @ K.transpose(-2, -1)`, and it is the first half of attention. Next you divide by the square root of 64 and apply softmax over k.
### Follow-ups
- What would the output "bhqkd" mean, and why is it a bad idea?
- Over which axis is the softmax, and what goes wrong with the other one?
### Common wrong answers
- "The output has shape (2, 8, 5, 64)." d is summed away.
- "q and k must have the same size." They do not, as cross-attention shows.

# phases/01-math-foundations/14-norms-and-distances
## Measure one vector three ways | concept | 1 | 4
Work out the L1 norm, the L2 norm and the largest absolute entry of (3, -4, 0, 12). Which of them reacts most to one extreme entry, and where does each turn up in machine learning?
### Answer
L1 adds the absolute values: 19. L2 is the square root of 9 + 16 + 0 + 144 = 169, which is 13. The largest entry is 12. The maximum depends on one entry alone, L2 is pulled strongly by large entries because it squares them, and L1 counts all in proportion. L1 is used as a penalty to get sparse weights and as a loss that tolerates outliers. L2 is used for weight decay, gradient clipping and distances. The maximum is used to limit how much an attack may change each pixel.
### Follow-ups
- Which is always the largest of the three, and why?
- What does clipping this vector to an L2 norm of 1 do?
### Common wrong answers
- "The L1 norm is 11." The minus sign must go first.
- "They measure the same thing in different units." They can put two vectors in a different order.
## Cosine or Euclidean for embeddings? | tradeoff | 2 | 6
Your vector database asks for a distance: cosine, Euclidean or dot product. When does the choice change the ranking, and when does it not? What do you pick?
### Answer
If all vectors have length 1, it does not matter: the squared Euclidean distance is 2 - 2 × cosine, and the dot product equals the cosine, so all three give the same order. Many embedding models return such vectors. If lengths differ, the dot product favours long vectors, cosine ignores length, and Euclidean counts both. Pick the one the model was trained with, as its card states. If you are free to choose, normalize once when you store the vectors and use the dot product, which is the cheapest.
### Follow-ups
- What could the length of an embedding stand for?
- What happens if you normalize the documents but not the queries?
### Common wrong answers
- "Cosine is always best for text." It is the same as the others for normalized vectors, and wrong for a model trained on dot products.
- "Euclidean fails in high dimensions, cosine does not." On normalized vectors they give the same order, so they share the problem.
## Why L1 makes zeros and L2 does not | concept | 2 | 6
Two linear models are the same except for the penalty. With L1, 80 percent of the weights are exactly zero. With L2 none are, though many are small. Explain why.
### Answer
Look at the pull towards zero. The L2 penalty pulls with a force in proportion to the weight, so the pull fades as the weight shrinks and never finishes the job. The L1 penalty pulls with the same force at every size. If the data pushes back with less than that force, the weight goes all the way to zero and stays there. In a picture, the L1 limit is a diamond with corners on the axes, and the best point often lies on a corner. The L2 limit is a circle without corners. Use L1 to choose features, L2 to keep weights calm, and a mix when features are correlated.
### Follow-ups
- What does L1 do with two nearly equal features?
- Why does plain gradient descent rarely hit exactly zero, even with L1?
### Common wrong answers
- "L1 is stronger." With a large factor L2 can shrink everything more, and still makes no zeros.
- "The features with zero weight are useless." They may only be covered by another one.

# phases/01-math-foundations/15-statistics-for-ml
## Mean or median latency? | concept | 1 | 5
Nine requests take 1 second and one takes 31 seconds. Give the mean and the median. Which one do you put on the dashboard, and what else belongs there?
### Answer
The mean is (9 + 31) / 10 = 4 seconds, and the median is 1 second. No user waited 4 seconds, so the mean describes nobody. The median tells you what is usual, and it hides the one who waited 31 seconds. Show the median with high percentiles, such as the 95th and 99th, because a page or an agent that makes many calls will meet the slow ones often. Keep the mean for cost and capacity, where the total counts.
### Follow-ups
- An agent makes 20 calls, and 1 in 100 is slow. How often is the whole run slow?
- Why can you not average the 99th percentiles of ten servers?
### Common wrong answers
- "The median, because it ignores outliers." The outliers are the complaints you will get.
- "Remove the 31 as an error." It happened to someone.
## Is 82 against 79 a real win? | estimate | 3 | 8
Model A gets 79 percent on 200 test questions and model B gets 82. Is B better? Estimate the noise, say how you would test it properly, and roughly how many questions you need to be sure of a gap of 3 points.
### Answer
With 200 questions and a score near 80 percent, one score has a standard error of √(0.8 × 0.2 / 200), about 2.8 points. The gap between two separate scores has about 4 points, so a gap of 3 is well inside the noise. Both models answered the same questions, so use that: compare them question by question and look only at those where they disagree, with McNemar's test or a paired bootstrap. That removes much of the noise. Without pairing, seeing a 3 point gap reliably takes about 2,800 questions for each model. Pairing usually needs far fewer, and how many depends on how often the two disagree.
### Follow-ups
- B wins 16 questions that A loses, and A wins 10 that B loses. What do you conclude?
- What changes if you tried 20 prompts and report the best one?
### Common wrong answers
- "82 is more than 79, so ship it." Run it again with other questions and the order may flip.
- "Not significant means that they are equal." It means that this test cannot tell.
## Stopping the test on a good day | debug | 2 | 6
A team checks its A/B test every morning and stops as soon as the p-value is under 0.05. Half of their "winners" bring nothing after the launch. What is wrong?
### Answer
A limit of 0.05 allows a 5 percent chance of a false alarm for one look. Every extra look is another chance for noise to cross the line, and they stop at exactly the moment when noise is on their side. With daily looks over a few weeks, the false alarm rate goes well above 20 percent. The effect they report is also too large, because they stop at a peak. Fix the sample size in advance and look once, or use a method made for repeated looks, such as sequential testing with corrected limits. Watching for harm every day is fine.
### Follow-ups
- How do you choose the sample size beforehand?
- Why is it fine to stop early for harm but not for success?
### Common wrong answers
- "Use a p-value of 0.01." It helps a little, and the same trick breaks it too.
- "The users changed after launch." Possible, but not in half of all cases.

# phases/01-math-foundations/16-sampling-methods
## Temperature on three tokens | estimate | 2 | 7
Three tokens have the scores 2, 1 and 0. Estimate their probabilities at temperature 1, 0.5 and 2. What does temperature do, and what does it not do?
### Answer
Divide the scores by the temperature, then apply softmax. At 1: about 67, 24 and 9 percent. At 0.5 the scores become 4, 2 and 0: about 87, 12 and 2 percent. At 2 they become 1, 0.5 and 0: about 51, 31 and 19 percent. A low temperature sharpens, a high one flattens, and close to 0 the best token always wins. The order never changes, and the model does not get smarter or know more. Temperature only decides how often you take something other than its first choice.
### Follow-ups
- What does top-p add that temperature cannot do?
- Why can two runs at temperature 0 still differ?
### Common wrong answers
- "Temperature 0 makes the answer correct." It makes it repeatable, more or less.
- "At temperature 2 each probability is halved." The scores are halved, not the probabilities.
## Keep 1,000 from an endless stream | concept | 3 | 7
You want a fair random sample of 1,000 requests from a log stream. You do not know how many will come, and you cannot store them all. How do you do it, and why is it fair?
### Answer
Reservoir sampling. Keep the first 1,000. For request number n after that, keep it with a probability of 1,000 / n, and let it replace a random one of those kept. It is fair because the chances balance: the newcomer gets in with 1,000 / n, and each kept one stays with a probability of 1 - (1,000 / n) × (1 / 1,000) = (n - 1) / n. Multiplied by its earlier chance of 1,000 / (n - 1), that is again 1,000 / n. So at every moment each request seen so far is in the sample with the same probability, using fixed memory and one pass.
### Follow-ups
- How do you get a sample that includes enough errors, which are rare?
- How do you merge the reservoirs of two servers fairly?
### Common wrong answers
- "Take the first 1,000." You get one moment of the day.
- "Keep each with a fixed 1 percent." The sample then grows without limit, or is too small on a quiet day.
## The price of one more digit | estimate | 2 | 6
You estimate a success rate by running an agent many times. With 100 runs your error is about 4 points. How many runs do you need for 0.4 points? What are cheaper ways to a better estimate?
### Answer
The error falls with the square root of the number of runs. Ten times less error needs 100 times as many runs: 10,000. That rule makes brute force expensive, so reduce the noise instead. Run both versions on the same tasks and compare in pairs. Split tasks into easy and hard groups and sample from each. Use more different tasks rather than more repeats of the same ones, since the tasks usually differ more than the runs do. And ask first if you need 0.4 points: the decision may already be clear at 4.
### Follow-ups
- Where does the figure of 4 points come from if the rate is about 80 percent?
- When do repeated runs of the same task help?
### Common wrong answers
- "1,000 runs, for ten times less error." That gives only about three times less.
- "More runs remove a biased test set." They only make the wrong number more exact.

# phases/01-math-foundations/17-linear-systems
## Solve it, do not invert it | tradeoff | 2 | 6
To solve Ax = b, a colleague writes `np.linalg.inv(A) @ b`. You suggest `np.linalg.solve(A, b)`. Explain why, and say what you do when there are thousands of different b.
### Answer
Solving factors A once and substitutes, which takes about a third of the work of forming the inverse. It is also more exact, because the inverse adds a second round of rounding errors, and that shows when A is close to singular. With many right-hand sides you still do not need the inverse: factor once and reuse it, with `lu_factor` and `lu_solve` from SciPy, or pass all b as the columns of one matrix. If A is symmetric and positive definite, as a covariance matrix is, use Cholesky, which halves the work again. An explicit inverse is worth it only when you need its entries.
### Follow-ups
- How do you notice that A is close to singular?
- What do you do if A is large and mostly zeros?
### Common wrong answers
- "They are the same formula, so the same result." On paper, yes. In floating point, no.
- "The inverse is better for many b." A stored factorization is as fast to use and more exact.
## Fit a line through three points | concept | 2 | 7
Fit y = m·x + c by least squares to (0, 1), (1, 2) and (2, 4). Give m, c and the three errors. What do you notice about the errors, and why must it be so?
### Answer
The averages are x = 1 and y = 7/3. The slope is the sum of (x - 1)(y - 7/3) over the sum of (x - 1)²: 3 / 2 = 1.5. Then c = 7/3 - 1.5 = 5/6, about 0.83. The line gives 0.83, 2.33 and 3.83, so the errors are 0.17, -0.33 and 0.17. They add up to 0, and so do the errors times x. That is no accident: least squares drops a perpendicular from y onto the plane of all lines, so what remains is at a right angle to both columns, the ones and x. If it were not, a better line would exist.
### Follow-ups
- Add the point (3, 20). What happens to the line, and what would you use instead?
- How do you write the same calculation with a matrix?
### Common wrong answers
- "Connect the first and the last point." Here the slope happens to be right, but the line passes 0.5 above the middle point.
- "The errors add up to 0, so the fit is good." They always do when there is an intercept.
## Two features that say the same thing | debug | 3 | 7
A linear model has the inputs "price in euros" and "price in dollars". It predicts well, but the weights are about +10,000 and -9,250, and they change completely after each retraining. What is happening, and what do you do?
### Answer
The two columns are almost multiples of each other, so the system is close to singular. Many pairs of weights give nearly the same prediction, because a large plus in one cancels a large minus in the other. Tiny changes in the data pick another pair. Predictions stay fine while the exchange rate stays as it was in training, and go wrong badly when it moves, since the errors are multiplied by thousands. Remove one of the columns, or add a ridge penalty, which picks the smallest weights among all that fit. Look at the condition number or the variance inflation factor to find such pairs.
### Follow-ups
- Why does the good test score not warn you?
- What does a random forest do with these two columns?
### Common wrong answers
- "The weights show that price in euros matters most." Single weights mean nothing here.
- "Scale the features." It changes the size of the weights, but they are still two copies of one thing.

# phases/01-math-foundations/18-convex-optimization
## Is this loss convex? | concept | 2 | 6
Say for each if the loss is convex in the weights: linear regression with squared error, logistic regression with cross-entropy, and a network with one hidden layer. Why does it matter, and why do people train networks anyway?
### Answer
The first two are convex: the line between any two points on the loss surface never runs below the surface, so every local minimum is a global one, and gradient descent with a sensible rate gets there from any start. The network is not. One proof is symmetry: swap two hidden units and you have other weights with the same loss, yet the average of the two is usually worse. People train networks anyway because the aim is a good solution, not the best one, and large networks have very many good solutions that are easy to reach.
### Follow-ups
- Does adding an L2 penalty keep a convex loss convex?
- When would you give up accuracy for a convex problem?
### Common wrong answers
- "Convex means that there is exactly one minimum." There may be many equally good ones, as with two identical features.
- "Cross-entropy is convex, so networks trained with it are." It is convex in the scores, not in the weights of earlier layers.
## What a limit costs | concept | 3 | 7
Minimize x² + y² with the condition x + y = 4. Find the point and the Lagrange multiplier. What does the multiplier tell you, and where does the same thought appear in running a system?
### Answer
At the best point the gradient of the target, (2x, 2y), is a multiple of the gradient of the condition, (1, 1). So x = y, and with the condition x = y = 2. The value is 8 and the multiplier is 4. The multiplier is a price: if the limit moves from 4 to 4.1, the best value grows by about 4 × 0.1 = 0.4. The exact value is 4.1² / 2 = 8.405. In operations it answers questions like "how much latency would I gain for one more GPU?". A multiplier of 0 means that the limit is not what holds you back, so relaxing it is a waste.
### Follow-ups
- What changes if the condition is x + y ≤ 4?
- How does a penalty term such as weight decay relate to a limit on the weights?
### Common wrong answers
- "The minimum is at (0, 0)." It breaks the condition.
- "The multiplier is only a trick for the calculation." It is often the most useful number in the result.

# phases/01-math-foundations/19-complex-numbers
## Size and angle of a complex number | concept | 1 | 4
Give the size and the angle of 1 + i. Use them to work out (1 + i) to the power of 8 without multiplying it out.
### Answer
The size is √(1² + 1²) = √2, and the angle is 45 degrees. When you multiply complex numbers, sizes multiply and angles add. So the eighth power has the size √2 to the power of 8 = 16 and the angle 8 × 45 = 360 degrees, a full turn. The result is 16. This is why the form with size and angle is so handy: a power becomes a simple stretch and turn.
### Follow-ups
- Which numbers give 1 when raised to the power of 4?
- What happens to the powers of a number whose size is below 1?
### Common wrong answers
- "1 to the power of 8 plus i to the power of 8, which is 2." A power does not spread over a sum.
- "The size is 2." It is the length of the arrow, √2.
## Turning vectors to mark positions | concept | 2 | 7
Multiply 3 + 4i by i, and say what happened to the point (3, 4). Rotary position embeddings turn parts of the query and key vectors by an angle that grows with the position. Why does that give attention a sense of relative distance?
### Answer
(3 + 4i) × i = 3i + 4i² = -4 + 3i. The point (3, 4) moved to (-4, 3): a turn of 90 degrees with the length unchanged. Multiplying by a number of size 1 always turns and never stretches. Rotary embeddings turn the query at position p by p·θ and the key at position q by q·θ. Their dot product depends only on the angle between them, so on (p - q)·θ. The score knows how far apart the tokens are and not where they stand. Different pairs of dimensions use different speeds, so near and far distances can both be told apart.
### Follow-ups
- Why are the values not turned, only queries and keys?
- What goes wrong with positions far beyond those seen in training?
### Common wrong answers
- "It adds the position to the vector." That is how the older kind works. This one turns.
- "Turning changes how large the vectors are." The length stays the same.

# phases/01-math-foundations/20-fourier-transform
## The tone that should not be there | debug | 2 | 6
You record at 16,000 samples a second. A machine nearby hums at 10,000 Hz. Your spectrum shows a tone at 6,000 Hz and nothing at 10,000. Why, and how do you prevent it?
### Answer
With 16,000 samples a second you can only tell frequencies up to half of that, 8,000 Hz. A faster tone does not disappear. Its samples are the same as those of a slower tone, mirrored at 8,000: 16,000 - 10,000 = 6,000 Hz. This is aliasing, and after recording nothing can separate the two. Remove everything above 8,000 Hz with a low-pass filter before sampling. The same happens when you shrink audio from 44,100 to 16,000 or make an image smaller by dropping pixels: filter first, or let a proper resampling function do it.
### Follow-ups
- At which rate must you record to see the 10,000 Hz tone?
- Why does a speech model trained at 16,000 fail on audio labelled wrongly as 8,000?
### Common wrong answers
- "The microphone cannot hear 10,000 Hz." Then there would be nothing at 6,000 either.
- "Filter out 6,000 Hz afterwards." You would remove real speech at that pitch too.
## Why the long way round is faster | estimate | 3 | 7
You apply a filter with 10,000 values to a signal with 1,000,000 samples. Compare the cost of doing it directly with doing it through the Fourier transform. When is direct better?
### Answer
Directly, each output needs 10,000 products: about 10 billion in total. In the frequency domain a convolution is a plain multiplication. You need two transforms, one multiplication and one transform back. A fast Fourier transform of about a million points costs in the order of n × log₂ n, so 20 million steps, and the whole job takes roughly 60 million: more than 100 times less. Direct is better for short filters. With 3 or 5 values, as in most convolution layers, it needs a few million products and no transforms.
### Follow-ups
- Why must you pad the signal with zeros first?
- How do you do it when the signal never ends?
### Common wrong answers
- "The transform is an approximation." It is exact, apart from rounding.
- "Then all convolution layers should use it." Their filters are far too short to gain.

# phases/01-math-foundations/21-graph-theory
## Put the steps of a pipeline in order | concept | 1 | 5
A pipeline has five steps. Chunk needs Load. Embed needs Chunk. Index needs Embed. Evaluate needs Index and Load. Give a valid order, say how a program finds one, and say what it does if someone makes Load depend on Evaluate.
### Answer
Load, Chunk, Embed, Index, Evaluate. The steps are a directed graph with an arrow from each step to those that need it. The program counts the open needs of each step, runs those with none, removes their arrows and repeats: a topological sort. Steps that are free at the same time can run in parallel. With the new dependency there is a circle. At some point steps remain and none is free, so the program must stop and name the circle instead of waiting forever.
### Follow-ups
- Is there a second valid order here?
- Which steps must run again if only Chunk changes?
### Common wrong answers
- "Sort them by name or by the order in the file." It works until someone adds a step.
- "A circle resolves itself after one round." No step in it can ever start first.
## Count paths with a matrix | concept | 2 | 6
A graph has the arrows 1→2, 2→3 and 1→3. Write its adjacency matrix A and work out A². What does the entry in row 1, column 3 of A² mean, and what do you get from A + A²?
### Answer
A has the rows (0, 1, 1), (0, 0, 1) and (0, 0, 0). A² has a single 1 in row 1, column 3, and zeros elsewhere. It counts the ways to go from 1 to 3 in exactly two steps: 1→2→3. The product adds up over all places in the middle, which is why it counts paths. A + A² counts the ways in one or two steps, so row 1, column 3 is 2: the direct one and the detour. In a knowledge graph the same calculation finds facts that are two hops apart.
### Follow-ups
- Why is A³ zero here?
- Why is this a poor method for a graph with a million nodes, and what do you use?
### Common wrong answers
- "A² squares each entry." That is the elementwise square, which would equal A here.
- "It gives the shortest path." It gives a count. The first power with a value above 0 gives the length.
## One round of message passing | concept | 2 | 6
Three nodes stand in a line: A - B - C, with the values 1, 2 and 6. In each round, a node takes the average of itself and its neighbours. Work out two rounds. What happens after many, and why does it limit graph networks?
### Answer
Round one: A = (1 + 2) / 2 = 1.5, B = (1 + 2 + 6) / 3 = 3, C = (2 + 6) / 2 = 4. Round two: A = 2.25, B = 8.5 / 3, about 2.83, and C = 3.5. After two rounds A has felt C, two steps away, so the number of rounds is how far a node can see. The values also move together: the gap between A and C fell from 5 to 2.5 to 1.25. After many rounds all are the same and the nodes cannot be told apart. This is called oversmoothing, and it is why many graph networks have only 2 to 4 layers or add skip connections.
### Follow-ups
- What do real graph networks learn, if the average is fixed?
- How would a node with 10,000 neighbours cause trouble?
### Common wrong answers
- "Use the new value of A when you compute B." All nodes update from the old values at the same time.
- "More layers always see more and work better." They see more and tell less apart.

# phases/01-math-foundations/22-stochastic-processes
## Where does this chain settle? | estimate | 2 | 7
Each minute, a working service fails with a probability of 0.1, and a failing one recovers with a probability of 0.5. In the long run, what share of the time does it work? Does the start matter, and which is the better investment: failing half as often or recovering twice as fast?
### Answer
In the long run the flow in both directions is equal: working × 0.1 = failing × 0.5. So it works five times as much as it fails, which is 5/6, about 83 percent. The start does not matter after a while, because each minute mixes the states. Failing half as often, 0.05, gives 0.5 / 0.55, about 91 percent. Recovering twice as fast, 1.0, gives 1 / 1.1, also about 91 percent. They are the same, since only the ratio counts. So choose the cheaper one, which is often the faster recovery.
### Follow-ups
- How long does a failure last on average before and after?
- When would the start matter forever?
### Common wrong answers
- "90 percent, because it fails 10 percent of the time." That ignores how long it stays down.
- "50 percent, since recovery is a coin toss." You must weigh both flows.
## How far does a random walk get? | concept | 2 | 6
A point takes 10,000 steps, each one unit left or right with equal chance. Where is it on average, and how far away is it typically? How does this explain the noise schedule of a diffusion model?
### Answer
On average it is at 0, because left and right cancel out. But the variance grows by 1 with each step, so after 10,000 steps the typical distance is √10,000 = 100. Variances add up, distances do not. Diffusion models use this when they add noise: many small independent steps are the same as one step with the summed variance. So training can jump straight to any noise level with one formula instead of simulating every step. They also shrink the image a little at each step, so that the total variance does not grow without end.
### Follow-ups
- How far is it typically after 40,000 steps?
- What changes if a step to the right has a chance of 51 percent?
### Common wrong answers
- "It is typically near 0, because the average is 0." The average says nothing about the spread.
- "10,000 steps, so about 10,000 away." Only if every step went the same way.
