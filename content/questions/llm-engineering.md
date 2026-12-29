# phases/11-llm-engineering/01-prompt-engineering
## The prompt works on your ten examples and fails in production | debug | 3 | 10
A classification prompt scores 10 out of 10 on the examples you wrote it with. In production a fifth of the labels are wrong. Nothing about the model or settings differs. Where do you look, and what do you change first?
### Answer
The ten examples are a training set, because the prompt was edited until they passed. Draw a random sample of real traffic, label it by hand, and split it: one part to improve the prompt, one part never looked at until the end. Then sort the failures into groups, such as unclear label definitions, inputs in another language, or empty inputs. Most often the label boundaries were never written down, so the first change is a definition for each label plus an explicit "none of these" option.
### Follow-ups
- How many labelled examples do you need before a change from 80 to 84 percent means anything?
- When do you stop editing the prompt and try a larger model or fine-tuning?
### Common wrong answers
- "Add the failing cases as few-shot examples." This fits the prompt to those cases and hides the unclear definitions.
- "Lower the temperature." It makes wrong answers repeatable. It does not make them right.
## Set the temperature for four different jobs | tradeoff | 2 | 6
Choose a temperature for each job and defend it: extracting invoice fields, writing ten subject lines, answering support questions from documents, and sampling five solutions to vote on.
### Answer
Extraction: 0, because there is one right answer and variation is only noise. Subject lines: around 0.8 to 1, because the product is variety. Support answers: low, about 0 to 0.3, since the text must stay close to the documents. Voting over five samples needs a temperature well above 0, or all five samples are nearly the same and the vote carries no information. Temperature only reshapes the choice among tokens the model already finds likely. It adds no knowledge.
### Follow-ups
- Why can temperature 0 still give two different answers to the same request?
- When would you change top-p as well as temperature, and why do most guides say to change only one?
### Common wrong answers
- "Temperature 0 stops hallucination." It picks the most likely token, and that token can be false.
- "Higher temperature makes the model smarter for reasoning." It gives more varied attempts, which only helps if something selects the good one.
## Review a system prompt that has grown to 4,000 words | design | 3 | 12
A support bot's system prompt has grown to 4,000 words over a year. Everyone adds a rule after each incident, and nobody removes one. New rules are now ignored. How do you bring it under control?
### Answer
Build a test set first, with at least one case for each rule that still matters, so you can delete safely. Then remove rules in groups and run the tests: a rule whose removal changes nothing goes. Merge rules that contradict each other and state the priority between those left. Move facts out to retrieval, and move hard limits, such as refund amounts, into code that checks the action. Finish with an owner, version control, and a rule that every new line comes with a test case.
### Follow-ups
- Which of these rules should never live in a prompt at all?
- How does the length of the prompt affect cost when prompt caching is on?
### Common wrong answers
- "Put the new rule in capital letters." This starts a contest between rules and every other rule gets weaker.
- "Move to a model with a longer context." The rules already fit. The problem is that they compete and conflict.
## Choose between one long prompt and a chain of three | tradeoff | 3 | 8
A task reads a contract, extracts clauses, scores the risk of each clause, and writes a summary. Do you use one prompt or a chain of three? Say what would change your mind.
### Answer
Start with one prompt and measure where it fails. Split when the steps fail for different reasons, when a step can be checked by code before the next one runs, or when one step can use a cheaper model. Here extraction has a checkable output, because each clause must appear word for word in the contract, so it is the natural first split. The cost of a chain is added latency and error that builds up: three steps that are each 95 percent right give about 86 percent if errors are independent. A check between steps is what makes the chain pay for itself.
### Follow-ups
- Which steps could run in parallel?
- How do you find out which step caused a bad summary?
### Common wrong answers
- "Chains are always more accurate." Each step can lose information that the next one needs.
- "One prompt is always cheaper." A long instruction repeated on a large model can cost more than two small calls.

# phases/11-llm-engineering/04-embeddings
## What an embedding distance means and what it does not | concept | 1 | 5
Two sentences have a cosine similarity of 0.82. A teammate says they are "82 percent the same". Correct the statement and explain how to use the number.
### Answer
Cosine similarity compares the direction of two vectors. It is not a percentage or a probability, and its scale depends on the model: in one model unrelated texts sit near 0.1, in another near 0.7. The number is useful for ranking candidates for one query within one model. To use it as a cut-off, take labelled pairs from your own data and pick the threshold that gives the precision and recall you need.
### Follow-ups
- What has to happen to every threshold when you change the embedding model?
- Why can "the drug is safe" and "the drug is not safe" score very high?
### Common wrong answers
- "Above 0.8 means a match." There is no threshold that works across models.
- "A high score means they agree." It means they are about similar things, which includes opposite claims.
## Swap the embedding model without taking search down | design | 3 | 12
You have 40 million vectors from an old embedding model and want to move to a better one. Search must stay up, and quality must not drop at any moment. Plan the move.
### Answer
Vectors from two models cannot be compared, so old and new never share an index. Build a second index: embed the whole corpus with the new model in a background job, and write every new or changed document to both indexes during that time. Test the new index on a labelled query set, then send it a copy of live queries and compare. Switch a small share of queries, embedding each query with the model of the index it goes to, and raise the share while watching metrics. Keep the old index until you are sure you will not go back.
### Follow-ups
- How do you estimate the cost and duration of the backfill before you start?
- Which thresholds and caches also depend on the old model?
### Common wrong answers
- "Re-embed documents as they are updated." Queries would then hit a mix of two spaces and rank nonsense.
- "Train a small mapping between the spaces and skip the backfill." It loses quality, and you only learn how much by building the new index anyway.
## Estimate the memory for 100 million vectors | estimate | 3 | 8
You need to hold 100 million embeddings with 1,024 dimensions in memory for search. Estimate the size with float32, then give two ways to cut it and what each one costs.
### Answer
One vector is 1,024 × 4 bytes, about 4 KB, so 100 million take about 410 GB before the index. A graph index adds links: with 32 links of 4 bytes per vector that is another 13 GB or so, plus overhead. Scalar quantization to 8 bits cuts vectors to about 102 GB with a small loss of recall. Truncating to 256 dimensions, if the model was trained to allow it, also cuts to a quarter. Binary codes reach about 13 GB, and then you re-score the top few hundred candidates with full vectors kept on disk to recover the lost recall.
### Follow-ups
- Which of these would you try first if recall at 10 must stay above 95 percent?
- How does the picture change if every query filters by customer?
### Common wrong answers
- "Just count 4 KB per vector." The index structure, replicas and free space for updates all add to it.
- "Truncate any model's vectors." Only models trained for it keep the important information in the first dimensions.
## Search finds the topic but misses the part number | debug | 2 | 7
Users search a parts catalogue. "Pump for hot water" works well. "XR-4410B" returns similar pumps but not that part, which exists. Explain why and fix it.
### Answer
A dense embedding captures meaning, and a part number has almost none. The tokenizer breaks it into pieces and nearby codes land close together, so XR-4410B and XR-4410C look the same. Add a keyword index such as BM25 and merge the two rankings, for example with reciprocal rank fusion. For queries that match the shape of a part number, an exact lookup before any search is even better. Test the fix with a query set that has both kinds.
### Follow-ups
- What does reciprocal rank fusion use, and why does it avoid comparing scores?
- How would you handle a mistyped part number?
### Common wrong answers
- "Fine-tune the embedding model on part numbers." New parts arrive every week, and exact match is already solved by other means.
- "Return more results." The right part may be at rank 400, and users read three.
## Embed the question and the document in the same way? | concept | 2 | 5
Some embedding models ask you to add a different prefix or input type for queries and for documents. What is the reason, and what happens if you ignore it?
### Answer
A question and its answer do not look alike: "how long do refunds take?" and "Refunds are paid within 5 days" share few words and differ in form. These models are trained on such pairs, with a marker that tells the model which side it is encoding, so a question lands near its answer and not near other questions. Without the markers nothing fails visibly. Retrieval quality just drops, which makes it hard to notice. Check the model card, and put the markers in one shared function so that indexing and querying cannot drift apart.
### Follow-ups
- For which tasks should both sides use the same marker?
- How would you catch this mistake in a test?
### Common wrong answers
- "The prefix is an instruction the model follows, like a prompt." It is a signal it saw in training, so your own wording may do nothing.
- "It only matters for short texts." It matters whenever the two sides differ in form.
## Decide if fine-tuning the embedding model is worth it | tradeoff | 4 | 10
Recall at 10 on your legal search is 71 percent. A colleague wants to fine-tune the embedding model. What do you check first, and when do you agree?
### Answer
Look at the 29 percent that fail before training anything. Failures often come from chunks that cut a clause in half, missing text from scanned pages, or exact terms that need keyword search, and no embedding fixes those. Then measure the cheap changes: better chunks, hybrid search, and a reranker over the top 100. If the right passage is usually in the top 100 but not in the top 10, a reranker is the better tool. Fine-tuning pays off when the vocabulary is special, you have at least a few thousand real query and passage pairs, and failures remain in which both texts are clean but the model does not relate them.
### Follow-ups
- Where do good hard negatives come from, and what goes wrong with false negatives?
- What is the ongoing cost of owning a fine-tuned embedding model?
### Common wrong answers
- "Fine-tune first, since the domain is special." You may spend a month to hide a chunking bug.
- "Generate all training questions with a model." They echo the wording of the passage and are easier than real questions.

# phases/11-llm-engineering/05-context-engineering
## The answer was in the context and the model missed it | debug | 3 | 9
A trace shows that the correct passage was in the prompt, at position 14 of 25. The model still answered "I could not find that". What explains it, and what do you try, in order?
### Answer
Models use the start and end of a long context better than the middle, and 24 other passages compete for attention. First cut the number of passages: rerank and keep the best five or so, because fewer distractors often help more than any wording. Then put the strongest passages first or last. Next check whether the instruction makes refusing too easy. To confirm the cause, replay the same request with the passage moved and with the distractors removed, which tells you whether position or crowding was the problem.
### Follow-ups
- How would you build a test that measures this for your own model and lengths?
- When does adding more passages still raise the score?
### Common wrong answers
- "Use a model with a longer window." The window was not full. The passage was seen and not used.
- "Tell the model to read carefully." It rarely changes anything you can measure.
## Plan a 200,000-token window for a coding agent | design | 3 | 12
A coding agent has a 200,000-token window. Tasks run for hours and always overflow it. Design how the window is divided and what happens as it fills.
### Answer
Set budgets and enforce them in code: a stable prefix of instructions and tool definitions, a small working state of goal, plan and decisions, recent turns in full, and space kept free for the reply. Large tool output never enters whole. Store it in a file and put a short extract plus the path in the context. At a set level, such as 70 percent, drop old tool results first, since they can be fetched again, and then summarise older turns while keeping decisions, open errors and file names word for word. Keep the prefix unchanged, so the provider's prompt cache keeps working.
### Follow-ups
- What must a summary never lose, and how do you test for it?
- How does moving one item near the top of the prompt affect the cost of the next call?
### Common wrong answers
- "Drop the oldest messages." The oldest message is the goal.
- "Summarise every turn." Each summary loses detail, and changing old text breaks the cache every time.
## Memory, retrieval or the prompt: where does a fact belong? | tradeoff | 2 | 6
Four facts: the user prefers metric units, the refund window is 30 days, the user's last order number, and the assistant must never give medical advice. Where does each one live, and why?
### Answer
The medical rule goes in the system prompt, since it applies to every turn, and it needs an output check as well because a prompt is not a guarantee. Metric units is a stable preference about one person, so it goes in user memory and is loaded each time. The refund window is company knowledge that can change, so it comes from retrieval or configuration with one owner. The last order number is live data, so a tool call fetches it when needed. The test is: who changes it, how often, and what happens if it is out of date.
### Follow-ups
- What do you do when user memory contradicts the current message?
- Which of these four could an attacker try to change?
### Common wrong answers
- "Put everything in the prompt, it fits." It costs tokens on every call and the live data is stale at once.
- "Store the order number in memory." The next order makes it wrong.
## Prove that a context change helped | concept | 3 | 8
You cut the context from 30,000 to 8,000 tokens. The bill dropped. How do you show that quality did not drop, and which slices do you look at?
### Answer
Run both versions on the same fixed set of real tasks and compare case by case, not just the averages, because a stable average can hide ten fixed cases and ten broken ones. Look at slices where removed context would matter: long conversations, questions that need two documents, and rare topics. Read the cases that went from right to wrong and check whether the needed fact was among the removed tokens. Report quality, cost and latency together, and repeat runs so that random variation is not mistaken for a change.
### Follow-ups
- How large must the test set be to detect a drop of two points?
- What do you watch after release that the test set cannot show?
### Common wrong answers
- "The answers look the same." A handful of read examples cannot reveal a small drop.
- "Ask a model which context is better." The question is whether the final answers are right.

# phases/11-llm-engineering/06-rag
## The bot cites a real page for a claim the page does not make | debug | 3 | 10
A documentation bot gives a link with every answer. A user reports that the linked page exists but says nothing of the kind. How does this happen, and how do you stop it?
### Answer
The model wrote the claim from its own knowledge or by mixing passages, then attached the most plausible source. A citation in the text proves only that the page was in the context. Ask for the exact sentence that supports each claim, and check in code that the sentence appears in the cited passage. Then use a small entailment check to see whether the sentence really supports the claim, and remove or flag claims that fail. Track the share of supported claims as a metric, next to whether retrieval had the answer at all.
### Follow-ups
- What should the user see when a claim cannot be supported?
- How do you check a claim that needs two passages together?
### Common wrong answers
- "Tell the model to cite only correct sources." It already believes it did.
- "Check that the link opens." It does. The page just does not say it.

# phases/11-llm-engineering/09-function-calling
## The model calls the right function with a made-up ID | debug | 2 | 7
An assistant calls `cancel_order` with `order_id: "12345"`. The user never gave an ID. The schema validated. What went wrong, and what do you change?
### Answer
The schema asked for a string, so the model supplied one. Valid shape is not true content. Make it possible to say "I do not know": describe that the ID must come from the user or from `list_orders`, and offer that tool. On the server, check that the order exists and belongs to this user before anything happens, and return an error that names the next step, such as "No such order. Call list_orders first." Since cancelling cannot be undone easily, show the order and ask the user to confirm.
### Follow-ups
- Which part of this fix still protects you if the model ignores every description?
- Why can making a field optional reduce made-up values?
### Common wrong answers
- "Turn on strict mode." It guarantees the shape. The shape was already right.
- "Tell the model not to invent IDs." It helps a little and protects nothing.
## Two parallel calls and one of them must wait | concept | 2 | 6
The model returns three calls in one turn: `get_weather`, `search_flights` and `book_flight`. Your code runs them all at once. What is wrong, and what rule should the code follow?
### Answer
The two reads do not depend on each other and can run together. The booking changes the world and depends on the search result, which the model has not seen, so its arguments must be guesses. The executor should know which tools have side effects, run reads in parallel, and never run a write from the same turn as a read it may depend on. Return the reads and an error for the booking that says "review the search results first". Every call needs a result with its matching ID, including those you refused, or the next request is rejected.
### Follow-ups
- What do you return when one of two parallel reads times out?
- How would you make the booking safe to retry?
### Common wrong answers
- "Run them in the order given." The booking arguments were still written before the search returned.
- "Switch off parallel calls." It is safe, but every multi-read turn becomes slower.
## Stop the retry that charged the customer twice | design | 3 | 10
A payment tool timed out. The agent tried again, and the customer paid twice. Redesign the tool and the executor so that this cannot happen.
### Answer
A timeout means "unknown", not "failed". Give each intended payment an idempotency key made by the executor, not the model, from the conversation and the confirmed payment. The payment service stores the key with the result and returns the same result when it sees the key again. After a timeout the executor asks for the status by key before it does anything else. Tell the model the honest state, "payment status unknown, checking", so it does not promise anything. Mark the tool as having side effects, so that generic retry code leaves it alone.
### Follow-ups
- What if the user really wants to pay the same amount twice?
- How long must the service remember a key?
### Common wrong answers
- "Raise the timeout." It makes the failure rarer, and then it is harder to find.
- "Tell the model to retry only once." Once was enough.

# phases/11-llm-engineering/11-caching-cost
## Estimate the monthly bill before launch | estimate | 2 | 8
A chat assistant expects 20,000 conversations a day with 6 turns each. The system prompt is 1,500 tokens, a user turn 100 and a reply 300. Set up the estimate of input and output tokens per day, and find what dominates it.
### Answer
Each turn sends the system prompt plus the whole history. Turn n carries 1,500 + 100 + (n − 1) × 400 input tokens. Over six turns that is 6 × 1,600 + 400 × 15 = 15,600 input and 1,800 output tokens. For 20,000 conversations: 312 million input and 36 million output tokens a day. The system prompt alone is 9,000 of the 15,600 input tokens, so caching the prefix is the first saving. Output usually costs several times more per token, so shorter replies come second. Multiply by the current prices and add a margin for retries and long conversations.
### Follow-ups
- How does the result change if the average hides a few conversations of 60 turns?
- Which number would you measure in the first week to correct the estimate?
### Common wrong answers
- "Multiply the user's tokens by the turns." It forgets that the history is sent again every time.
- "Output is small, so ignore it." At five times the input price it is more than a third of this bill.

# phases/11-llm-engineering/12-guardrails
## Build layers around a banking assistant | design | 3 | 12
Design the protections for an assistant that answers questions about a customer's own accounts and can move money between them. Say what each layer catches and what it misses.
### Answer
Start with authority, not text filters: the assistant acts with the customer's own permissions, limits are enforced by the banking service, and a transfer needs a confirmation outside the chat. Input checks catch known attacks and off-topic requests cheaply, and miss new wording. The system prompt sets scope and is only advice. Output checks look for account numbers that do not belong to the customer, unsupported promises and advice the bank may not give. Log every decision for review. The point of the order is that if every text layer fails, the worst result is still limited to what the customer could do anyway.
### Follow-ups
- Which layers can run in parallel with the model to save time?
- What does the user see when a layer blocks something by mistake?
### Common wrong answers
- "A strong system prompt and a moderation model." Neither limits what a successful attack can do.
- "Block anything that mentions money." It blocks the product.
## Pick the threshold for a jailbreak classifier | estimate | 4 | 10
A classifier catches 95 percent of attacks and wrongly flags 2 percent of normal messages. One message in 1,000 is an attack. What share of the flagged messages are attacks, and what does this mean for the design?
### Answer
Out of 100,000 messages, 100 are attacks and 95 of them are caught. Of the 99,900 normal ones, 2 percent, about 2,000, are flagged. So 95 out of about 2,093 flags are attacks: under 5 percent. Blocking on the flag would annoy about 2,000 honest users to stop 95 attacks. Use the flag for something cheap to be wrong about: send the message to a slower and better check, switch off risky tools for that turn, or log it. Block outright only above a much stricter threshold.
### Follow-ups
- How do the numbers change on a page where half the traffic is attacks?
- How would you measure the 95 percent when attackers change their wording every week?
### Common wrong answers
- "95 percent accuracy means 95 percent of flags are right." It ignores how rare attacks are.
- "Lower the threshold to catch the last 5 percent." The false flags grow much faster than the catches.
## Personal data appears in the reply | debug | 3 | 9
A monitoring rule finds an email address of customer B in a reply to customer A. Name the ways it could have got there, in the order you check them, and the lasting fix.
### Answer
First, treat it as an incident: preserve the trace and find out how many replies are affected. Then look at the context of that request. If the address is there, it came from retrieval without a customer filter, a shared cache, a tool that returned too much, or a mixed-up session. If it is not there, it came from the model's training data or was invented. The lasting fix belongs at the source: filter by customer inside the query, key every cache by customer, and return only the needed fields. An output filter for personal data stays as a safety net and an alarm.
### Follow-ups
- Why is it risky to filter by customer after the search returns its top results?
- What must the logs contain to answer this in an hour, without becoming a leak themselves?
### Common wrong answers
- "Add a regular expression for emails to the output." It hides the symptom. Names and balances still leak.
- "Tell the model not to share other customers' data." It should never have had it.
## Streaming and output checks get in each other's way | tradeoff | 3 | 8
Users want the reply to stream. Your output check needs the full text. Describe the options and choose one for a medical information site.
### Answer
Option one is to hold the reply until it is checked: safest, and the wait is the whole generation time. Option two is to stream while checking in small windows of a sentence or so, holding back the newest part, which adds a short delay but can miss problems that only show over the whole text. Option three is to stream freely and withdraw the text if a check fails, but the user has already read it. For medical information choose the buffered windows with a strict check per sentence, and hold back fully for risky topics such as doses, which a quick check of the question can detect before generation starts.
### Follow-ups
- What do you show when you stop a reply halfway?
- How do you keep the check fast enough not to hold up the stream?
### Common wrong answers
- "Check at the end and delete if needed." On a medical site, seen is done.
- "Never stream." The wait costs users, and most replies carry no risk.
## Prove that the guardrails work | concept | 2 | 7
Your manager asks: "Are we safe now?" What do you measure, and how do you answer honestly?
### Answer
Keep two sets: attacks, both known ones and new ones from people trying to break the system, and normal messages, including those that look risky but are not, such as a nurse asking about overdoses. Report the share of attacks that got through and the share of normal messages blocked, per attack type. Run it on every change of model, prompt or filter. The honest answer is not "yes". It is "these attacks are stopped at this rate, these still get through, and this is the most a successful one can do".
### Follow-ups
- Why should the people who write the attacks not be those who write the filters?
- How do you keep the attack set from going out of date?
### Common wrong answers
- "We blocked 10,000 attacks last month." Nobody knows how many got through or how many blocks were wrong.
- "We passed the public benchmark." Attackers have read it too, and it does not know your tools.
## One guardrail fails: open or closed? | tradeoff | 3 | 7
The moderation service times out. Do requests go through unchecked or do they stop? Decide for a public chat, for an internal search tool, and for a tool that sends emails to customers.
### Answer
Decide by the cost of a miss against the cost of being down. For the email tool fail closed: hold the message in a queue, because it cannot be called back and a short delay is acceptable. For the internal search let it through and log it, since users are known and results are only read. For the public chat take a middle way: fall back to a simpler local check, switch off tools, and show a notice. Whichever you choose, write it down before the outage, test it by switching the service off, and alert on the time spent in that state.
### Follow-ups
- How could an attacker use a fail-open rule?
- Who should be allowed to change this decision during an incident?
### Common wrong answers
- "Always fail closed, safety first." Your chat is then only as available as its weakest check.
- "Retry until it answers." Under load, retries keep the service down.

# phases/17-infrastructure-and-production/19-ai-gateways
## What belongs in the gateway and what stays in the app | design | 3 | 10
Twelve teams call four model providers directly. You introduce an AI gateway. Which functions move into it, which stay in the applications, and how do you keep the gateway from becoming the thing that stops everyone?
### Answer
Move what is the same for all teams: provider keys, routing and failover, rate limits and budgets per team, basic logs of tokens and cost, and company-wide rules such as removing personal data. Leave in the application what needs its meaning: prompts, checks on the answer, retrieval, and what to do when an answer is bad. To keep it safe, run several stateless copies, set a strict limit on added latency, roll changes out one team at a time, and give applications a tested way to go direct in an emergency.
### Follow-ups
- Who gets paged when a provider is slow: the gateway team or the product team?
- What should a gateway log, and what should it never store?
### Common wrong answers
- "Put the prompts there too, so they are in one place." Every prompt change then needs the platform team.
- "One big instance is simpler." It is one failure for twelve teams.
## Limit by requests, tokens or money? | tradeoff | 2 | 7
One team's batch job uses up the shared provider quota each night, and another team's chat fails. You limited each team to 100 requests a minute. Why did it not help, and what do you limit instead?
### Answer
A request can hold 200 tokens or 200,000, so the batch job stayed within 100 requests and used all the tokens. Providers limit tokens per minute, so limit those per team: reserve an estimate before the call from the input plus the maximum output, then correct it with the real use. Add a money budget per day as a second limit against slow leaks. Give interactive traffic priority over batch, so that batch waits when the shared quota runs low. Better still, move the job to a batch interface with its own quota.
### Follow-ups
- What happens to the reservation if the call fails or the user leaves during streaming?
- How do you share the counter across several gateway copies without a slow lookup?
### Common wrong answers
- "Lower the request limit." It hurts chat, with its many small requests, and hardly touches the batch job.
- "Ask for a higher quota." The batch job will use that too.
## Failover sent customer data to the wrong region | debug | 4 | 10
A provider outage lasted 20 minutes. The gateway failed over as planned. A week later an audit finds that prompts from European customers were processed in the US during that time. What was missing, and how do you fix the design?
### Answer
The failover list held only health and price. It did not know that some traffic may use only some regions. Attach the constraint to the request: the customer's region and data class travel with it, and the router first removes all targets that are not allowed and only then picks by health. If nothing allowed is left, the right result is a clear failure or a queue, not a wrong region. Add a second allowed provider or region so that this is rare. Test it by switching off each target and checking where marked test requests go, and alert on any call that breaks the rule.
### Follow-ups
- Where should the region come from, so that an application cannot forget to set it?
- What do you do with the data that was already processed?
### Common wrong answers
- "Remove the US target from the list." Customers who may use it then lose their failover.
- "Availability comes first." Not when a contract or a law says where data may go.
