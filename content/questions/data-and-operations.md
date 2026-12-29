# phases/02-ml-fundamentals/09-model-evaluation
## Good score, wrong probabilities | concept | 3 | 8
A model that predicts loan defaults ranks customers very well. When it says "10 percent", 25 percent really default. Is the model useless? Explain ranking and calibration, and how to repair it.
### Answer
Ranking asks whether riskier customers get higher scores, which AUC measures. Calibration asks whether the number is right: of all customers with 10 percent, about 10 percent should default. This model does the first well and the second badly. For "check the 100 riskiest" it is fine. For setting interest rates it is not, since these use the number itself. Repair it on held-out data by learning a mapping from score to observed frequency, with Platt scaling or isotonic regression. The order stays the same, so the AUC hardly changes. Check with a reliability curve, and for important groups separately.
### Follow-ups
- Why must the mapping not be learned on the training data?
- What can make a calibrated model wrong again after half a year?
### Common wrong answers
- "The AUC is 0.9, so the probabilities are right." AUC does not change if you halve every score.
- "Move the threshold." That changes the decision and not the wrong number.

# phases/17-infrastructure-and-production/08-inference-metrics-goodput
## Which figure does the user feel? | concept | 1 | 6
Explain time to first token, time per output token and goodput using a chat and a nightly batch job. Which one do you optimise for each?
### Answer
In chat, the time to first token is the silence before something appears, and the time per output token is the speed at which the text then flows. It should be faster than reading, and beyond that nobody notices. In the batch job no one is watching: only the total number of tokens per second and the cost count. Goodput connects both views: how many requests per second meet the promised limits, such as first token under 500 ms and under 50 ms per token. A server can produce many tokens in total and still have poor goodput, because every single user is waiting.
### Follow-ups
- Which part of the time to first token grows with the length of the prompt?
- Why do you state these figures as a percentile and not as an average?
### Common wrong answers
- "Tokens per second is the measure of speed." For all users together or for one? The two often move in opposite directions.
- "Goodput is throughput without errors." It counts the requests that were fast enough.

# phases/17-infrastructure-and-production/13-llm-observability
## Instrument at the right layer | concept | 2 | 7
Your gateway records every model call with tokens and duration. Yet you cannot answer why an agent gave a wrong reply. What is missing, and where does it have to be recorded?
### Answer
The gateway sees single calls. It does not know that twelve of them belong to one task, which documents the search returned, which tool failed, or what the user wanted. These things exist only in the application. So record there a trace per task with spans for search, tools and model calls, and pass its ID to the gateway, so that both sides connect. The gateway stays the best place for cost, limits and failures across all teams, because nobody can forget it. Each layer records what only it knows.
### Follow-ups
- Which attributes would you require from every team?
- What do you do for an application you cannot change?
### Common wrong answers
- "Log the full prompts in the gateway, then we have everything." You have text without connection, and a data protection problem.
- "Instrument only the application." Then figures are missing for whoever forgot it.
## Keep the right one percent | design | 3 | 8
You have 10 million traces a day and money to keep one percent. Design the sampling so that you can still explain faults and calculate correct averages.
### Answer
Random selection at the start throws away 99 percent of the rare faults. Decide after the trace has ended: keep all with errors, very slow or expensive ones, bad user ratings, and those with a safety event. From the ordinary ones keep a random sample. Calculate totals such as cost and latency from counters over all requests, not from the kept traces, or store with each trace how likely it was to be kept and weight it. Decide per whole trace and not per span, or you get torso traces. The price is a buffer that holds traces until they end.
### Follow-ups
- What do you do if errors suddenly make up 20 percent?
- For how long do you keep which part?
### Common wrong answers
- "Every hundredth request." Of ten serious faults a day, you see one every ten days.
- "Only the errors." Without normal ones you cannot say what is different about the faulty ones.
## Prompts in the logs | tradeoff | 3 | 7
Developers want to see full prompts and replies in order to find faults. The data protection officer wants none. Design a solution that works for both.
### Answer
Separate the measurements from the content. Figures, versions and IDs go into the normal tracing and are visible to all developers. The content is stored separately and encrypted, with a short life such as 14 days, and the trace holds only a reference. Before storing, remove known patterns such as account numbers, knowing that this never catches everything. Access needs a reason and is logged. Large or especially sensitive customers can switch it off entirely. For finding faults, a case that a user has explicitly shared is often enough. Settle before storing how a deletion request reaches all copies, including the test sets made from traces.
### Follow-ups
- What do you do about a fault at a customer who has it switched off?
- May these contents be used for training?
### Common wrong answers
- "Remove names and store everything." The rest of the text often says who it is.
- "Store nothing." The first serious fault then cannot be explained.
## What an alert should be about | design | 2 | 7
Your team gets 60 alerts a day from the LLM service and ignores them. Reduce them to what should wake someone at night, and say what happens to the rest.
### Answer
Someone is woken only when users are being harmed now and a person can do something about it: too few requests meet the promised time, the error rate uses up the monthly allowance quickly, cost per hour is several times the usual, or a safety rule was broken. A single slow request, high GPU load or one failed call that a retry repaired are not. These go to a dashboard or a ticket for the morning. Each remaining alert gets a short instruction on what to do first. Go through the last month: which of the 1,800 led to an action? Delete the others.
### Follow-ups
- How do you alert on worse answers, when nothing fails technically?
- How do you make sure that you have not removed too much?
### Common wrong answers
- "Raise all thresholds." The unimportant ones then come later, and the important ones as well.
- "Better too many than too few." With 60 a day, the important one is ignored too.

# phases/17-infrastructure-and-production/21-ab-testing-llm-features
## How many users does the test need? | estimate | 3 | 9
Today 20 percent of users accept a suggestion. You want to detect a rise to 22 percent. Estimate roughly how many users you need per group, and how long it takes with 5,000 users a day.
### Answer
A rule of thumb for 80 percent power at the 5 percent level is n ≈ 16 × p × (1 − p) / d² per group. With p of about 0.21 and d = 0.02, this gives 16 × 0.166 / 0.0004, about 6,600 per group or 13,300 in all. That is reached in under three days at 5,000 a day, if they are new users each day. Run it for one or two full weeks anyway, because weekdays differ from weekends. Half the difference needs four times as many users. If you do not have those, measure something that varies less, or use figures from before the test to reduce the noise.
### Follow-ups
- What changes if the same users come back every day?
- Why do you randomise by user and not by request?
### Common wrong answers
- "A thousand per group is always enough." At this size a rise of 2 points will be missed most of the time.
- "Stop as soon as it is significant." If you look every day, chance will make you stop too often.
## Test ten prompts at once | debug | 3 | 7
A team tests ten prompt versions against the current one. One is significantly better at the 5 percent level, and it is released. The effect disappears. Explain it and give the better procedure.
### Answer
With ten comparisons and no real difference at all, the chance of at least one false hit is 1 − 0.95¹⁰, about 40 percent. The winner was probably one of these. In addition, the best of ten looks better than it is even when there is a real effect. Better: use offline tests to reduce ten to two. Correct for the number of comparisons, with Bonferroni if a mistake is expensive, or Benjamini-Hochberg if you are searching among many. Then test the winner once more against the current version with fresh users. Settle the main measure beforehand, because ten measures cause the same problem as ten versions.
### Follow-ups
- Which offline test would you use for the preselection?
- What is the difference between the two corrections?
### Common wrong answers
- "Significant means it is real." With one test, mostly. With ten, it means little.
- "Users got used to it." Possible, but first exclude chance.
## Users see two versions of an assistant | design | 4 | 9
You test a new model in a chat that people use in teams. What makes this harder than testing a button, and how do you set up the experiment?
### Answer
Replies vary even for the same input, so there is more noise. Effects show up late: a wrong answer looks good today and leads to a complaint next week. Conversations go on for days, so changing the model in the middle spoils both groups. And team members share results, so the groups influence each other. Therefore assign by team and keep the assignment fixed, calculate with the number of teams and not of messages, and measure over weeks whether the task was done, along with cost, speed and wrong answers in a graded sample. Start with a small share and a rule for stopping early in case of harm.
### Follow-ups
- What do you do if you have only 40 teams?
- Which measure would you not trust, although it is easy to collect?
### Common wrong answers
- "Count the thumbs up." Few people click, and those who do like long and friendly answers.
- "Assign each message at random." One conversation then has two authors.

# phases/17-infrastructure-and-production/24-chaos-engineering-llm
## Write the first experiment | design | 2 | 8
Your chat service has a fallback model that has never been used in earnest. Design a first chaos experiment: hypothesis, extent, measurement and stop rule.
### Answer
Hypothesis: "If the main provider returns errors for five minutes, at least 98 percent of requests still get an answer in under eight seconds from the fallback." Extent: first the test environment, then in production one percent of the traffic of internal users, on a weekday morning with the team present. Method: the gateway answers with errors for this share. Measure success, latency, cost and the quality of a sample, because the fallback may answer quickly and badly. Stop rule: automatically if success falls below 95 percent, plus a switch that you have tested beforehand. Write down what you learned, repair it and repeat.
### Follow-ups
- Why is a slow provider often worse than one that is down?
- What do you expect to find in the first run?
### Common wrong answers
- "Switch off the provider in production and see." Without a hypothesis and a stop rule that is an outage.
- "The fallback is configured, so it works." Its key may have expired months ago.
## Load that empties the cache | debug | 4 | 9
During a test with many long prompts, your inference server's latency jumps from 2 to 40 seconds and stays there after the load has dropped. The GPU is fully busy. What is happening, and how do you prevent it?
### Answer
The memory for keys and values is full. The server evicts running requests, which then have to be computed again from the start of their prompt. This work evicts others, and so on: the GPU is busy, but mostly with repetitions. Clients that time out and try again keep the load high after it should have dropped. Prevent it by admitting only as many requests as fit in memory with their expected length, by limiting the prompt length per class, and by giving long prompts their own server. Refuse early with a clear message instead of taking on too much, and let clients wait longer after each failed attempt. Watch the number of evictions as an early sign.
### Follow-ups
- How do you get the server out of this state quickly?
- How would you recreate this safely as a regular test?
### Common wrong answers
- "Add more GPUs." It helps until the next long prompts, and the feedback loop remains.
- "The GPU is fully used, so everything is fine." It is computing the same things several times.

# phases/00-setup-and-tooling/09-data-management
## Results that nobody can reproduce | debug | 2 | 7
In March a model reached 91 percent. In June the same code gives 86. The folder contains `data_final.csv` and `data_final_v2.csv`. What was missing, and what do you set up so that this cannot happen again?
### Answer
The code was versioned and the data was not, so nobody knows which file led to the 91 percent. Give each data set a fixed identity: a checksum of the content, stored with where it came from, when and by which script. Never change a file: a new state is a new version. Each training run records the code commit, the data version, the settings, the random seed and the library versions. A tool such as DVC, or simply storage with versions and a small manifest in Git, does this. For the past: compare the number of rows and the dates of both files with old logs. Perhaps the 91 can still be explained.
### Follow-ups
- What do you do when a customer asks for their data to be deleted from an old version?
- Which of these could still differ although all versions are the same?
### Common wrong answers
- "Put the CSV into Git." It works for small files and makes the repository unusable with large ones.
- "Use clearer file names." The next name will be `final_really`.
## The same person in training and test | concept | 2 | 7
You have 10,000 X-ray images from 2,000 patients and split them randomly. The test score is excellent, but at a new hospital it is poor. Explain it and correct the split.
### Answer
With five images per patient, almost everyone has images in both parts. The model recognises patients, their bones or their device, and is rewarded for it in the test. That is leakage. Split by patient: all images of a person go to one side only. Even better for the real question is to split by hospital as well, so that the test asks "does it work somewhere new?". In general, split in the way you will use it later: by person if new people come, and by time if you predict the future. Also look for identical or nearly identical images in both parts.
### Follow-ups
- What do you do if one patient has 400 images?
- Why do you compute averages for scaling after the split?
### Common wrong answers
- "A random split is always fair." Only if the rows have nothing to do with one another.
- "The new hospital has worse devices." Perhaps, but you would have seen that with a proper split.
## Choose a file format | tradeoff | 2 | 6
You have 200 GB of events with 80 columns as CSV. Training reads 6 of the columns. What do you change, and what does it bring?
### Answer
Convert to Parquet. It stores by column, so reading 6 of 80 touches only a small part, instead of every row in full. Columns compress well, often to a fifth or less, and types are stored, so a number does not become text and a date is not guessed. Divide the files by a column that you often filter on, such as the day, in sizes of some 100 MB to 1 GB. CSV remains useful for small files and for exchange with people. For training that reads whole rows in random order, a format made for that, such as Arrow or shards of records, may be better.
### Follow-ups
- What goes wrong with a million tiny files?
- How do you add a column later?
### Common wrong answers
- "Compress the CSV with gzip." It gets smaller, but you still have to read all of it and cannot divide it.
- "Load it into a database." It is possible, but for reading columns in bulk it is more effort than needed.
## A dataset larger than memory | design | 2 | 7
The dataset has 500 GB, and your machine has 32 GB of memory. Describe how you go through it for training, including shuffling.
### Answer
Read it as a stream: the data lies in many shards, and each worker opens some of them, processes record by record and hands over batches. Only a few batches are ever in memory. True shuffling would need random access, so approximate it: shuffle the order of the shards for each epoch, and within a stream keep a buffer of, say, 10,000 records from which you draw at random. Mix the data once when you create the shards, because a buffer cannot repair data sorted by topic. Load ahead in the background, so that the GPU does not wait, and store the position so that you can continue after a crash.
### Follow-ups
- How do you prevent two workers from delivering the same records?
- How do you tell whether loading or the GPU is the limit?
### Common wrong answers
- "Rent a machine with 512 GB." It works until the data doubles.
- "Take a random sample that fits." You then train on six percent of the data.
## Check the data before training | design | 3 | 8
Every night new data arrives and a model is trained on it. On Tuesday a supplier changed a unit from euros to cents. The model was released on Wednesday. Which checks belong before training?
### Answer
Structure: all columns are there with the right type. Values: ranges, allowed values and the share of missing entries. Amount: the number of rows is close to that of the last days. Distribution: compare averages and quantiles with the previous week. A factor of 100 would have stood out at once. Relations: for example the total equals price times quantity. Hard violations stop the run and the old model stays, while softer ones raise a warning. A second barrier comes after training: the new model must not be worse than the old one on a fixed test set. And agree with the supplier that changes are announced.
### Follow-ups
- How do you avoid false alarms on public holidays?
- What do you do with data from Tuesday that is already in the store?
### Common wrong answers
- "The type was right, so the check passed." 1999 instead of 19.99 is still a number.
- "The model evens it out." It learns that everything has become a hundred times more expensive.
## Data you may not use | concept | 2 | 6
A colleague finds a perfect dataset on the internet: 2 million labelled reviews, with user names, "free for research". Your product is commercial. What do you check before you download it?
### Answer
The licence: "for research" usually rules out commercial use, and without a licence you have no rights at all. The origin: was the uploader allowed to pass the texts on, or were they collected against a site's rules? Personal data: names and reviews belong to people, so you need a legal basis, a purpose and a way to delete. The quality of the labels and who is represented. Write the answers down next to the data, with a link and date, because in two years someone will ask. If in doubt, ask the legal department before training: removing data from a trained model is very hard.
### Follow-ups
- Does it help to remove the user names?
- What do you do if the model has already been trained on it?
### Common wrong answers
- "It is public, so we may use it." Visible is not the same as permitted.
- "Nobody will notice." Until a customer's lawyer asks for the list of sources.

# phases/02-ml-fundamentals/08-feature-engineering
## Encode a column with 50,000 values | tradeoff | 3 | 8
You predict delivery delays. The column "postcode" has 50,000 different values. Compare three ways to encode it, and name the trap in the best one.
### Answer
One-hot creates 50,000 mostly empty columns: possible for linear models, poor for trees, and rare postcodes learn nothing. Hashing into, for example, 1,000 columns is compact and copes with new values, but mixes unrelated ones. Target encoding replaces the postcode with the average delay there: one strong column. Its trap is leakage: if the average includes the row's own delay, a postcode with one delivery gives the answer away. So compute it from other folds only and pull rare postcodes towards the overall average. Often derived values are better still: distance to the depot, region or population density, since they also work for new postcodes.
### Follow-ups
- What happens in production with a postcode that never occurred?
- When would you learn an embedding for it?
### Common wrong answers
- "Use the postcode as a number." 10115 is not half of 20230.
- "Drop the column, it has too many values." It is probably among the most useful.
## A feature that knows the future | debug | 3 | 8
A model that predicts cancellations reaches 0.98 AUC. The strongest feature is "number of support calls in the last 30 days". In production it drops to 0.71. Find the cause.
### Answer
Look at how the feature was computed for past customers. If the 30 days end at the date of the data export instead of the date of the prediction, they include calls made while cancelling. The model recognises the cancellation and does not predict it. In production these calls have not happened yet. Repair: set a prediction date for each row and use only what was known then, with the time at which it was recorded. Then split by time. As a rule, be suspicious of a result that is too good, and of a single feature that carries it. Ask for each one: would I have had this value at that moment?
### Follow-ups
- Which other columns in a customer table are often filled in only after the event?
- How does a feature store help with this?
### Common wrong answers
- "The behaviour of customers has changed." Not from 0.98 to 0.71 on the first day.
- "The model is overfitted, use more regularisation." The leak is in the test data as well.
## Which models need scaling? | concept | 1 | 5
You have age (18 to 90) and income (0 to 500,000). For which of these does scaling matter: logistic regression with regularisation, a decision tree, k-nearest neighbours, a neural network? Explain why.
### Answer
Nearest neighbours: very much, because distance is dominated by income and age hardly counts. Regularised logistic regression: yes, since the penalty treats all weights alike although their size depends on the unit. Neural network: yes, for stable and fast training. Decision tree: no, it only asks "greater than a threshold?", and the order does not change with scaling. Learn the average and spread on the training data only and use the same ones later. With strong outliers use the median and quantiles, and for income a logarithm often helps more than scaling.
### Follow-ups
- What happens if you compute the average over all the data before splitting?
- Does a random forest need it?
### Common wrong answers
- "Always scale, it cannot hurt." It can: with leakage before the split, or if the scaling is missing in production.
- "Scaling makes the data normally distributed." It moves and stretches them. The shape stays the same.
## Missing values that mean something | concept | 2 | 6
In a credit application the field "employer" is empty for 15 percent. A colleague fills it with the most common value. What information is lost, and what do you do instead?
### Answer
The gap itself says something: perhaps the applicant is unemployed, self-employed or does not want to say. If you fill it with the most common employer, these people look like its staff. Find out first why it is missing. Then add a column "employer missing" and treat empty as its own category. For numbers, fill in the median and add the same marker. Some tree models handle gaps themselves. Learn the values for filling on the training data only. And watch the share of gaps in production: if it rises from 15 to 60 percent, probably a form is broken and the customers have not changed.
### Follow-ups
- When is it acceptable to delete the rows?
- How can this marker become a fairness problem?
### Common wrong answers
- "Delete rows with gaps." You lose 15 percent of the applicants, and not a random 15 percent.
- "Filling is neutral." It claims something that nobody has said.
## Choose 20 out of 2,000 features | design | 3 | 8
You have 2,000 features and 5,000 rows. Someone calculates the correlation of each with the target, takes the best 20 and then does cross-validation. The result is excellent. What is wrong, and how is it done properly?
### Answer
The selection has already seen all rows, including those of the test folds. Among 2,000 random columns some correlate with the target by chance, and precisely those were chosen. Even with pure noise this gives a good result. Properly, the selection is a part of the model: within each fold, choose on the training part only, train, and test on the rest. As methods, use L1 regularisation, the importance on held-out data, or removing step by step. Look at how stable the choice is: if each fold selects other features, do not trust the list. Finally test once on data that nobody has touched.
### Follow-ups
- What do you do with two features that are almost the same?
- Why does looking at features one by one miss some of the useful ones?
### Common wrong answers
- "Cross-validation protects against this." Only for what happens inside it.
- "More features cannot do harm." With 5,000 rows and 2,000 columns they can.
## Handmade features or a deep network? | tradeoff | 2 | 6
For predicting next week's sales of 300 shops, a colleague wants a neural network on the raw data, "so that we need no features". You have three years of data. What do you suggest?
### Answer
Gradient boosting with good features first. Three years for 300 shops are about 47,000 weekly rows, which is little for learning everything from raw data, and on tables boosted trees are usually as good or better, faster and easier to explain. The features carry knowledge: sales last week and in the same week last year, holidays, promotions, weather, size of the shop. Compare everything against a simple rule such as "same as last week", because without it you do not know whether 12 percent error is good. A network makes sense for text, images and sound, or when there are far more related time series.
### Follow-ups
- What would make you try the network after all?
- Which feature would probably help the most?
### Common wrong answers
- "Deep learning makes features unnecessary." For images, mostly. For tables with 47,000 rows, rarely.
- "Try both and take the better one." Good, but in order: the cheap one first, as a yardstick.

# phases/02-ml-fundamentals/13-ml-pipelines
## Works in the notebook, not in production | debug | 2 | 7
A model scores 0.89 in the notebook. In production the same customer gets a different score. The model file is identical. Where is the difference, and how do you prevent it?
### Answer
The model is the same and its input is not. In the notebook the data was prepared with pandas, and in production someone rewrote it in another language: another rounding, another treatment of gaps, another order of columns, or averages calculated anew. This is training-serving skew. Take one customer, print the features on both sides and compare them one by one. To prevent it, save preparation and model as one object and use the same code in both places. Add a test that sends a hundred saved examples through production and compares the scores. Log the features used in production, so that you can also train on them later.
### Follow-ups
- What if production is too slow for the shared code?
- How do you monitor such a difference permanently?
### Common wrong answers
- "The customers have changed." It is the same customer.
- "Export the model again." The file was identical.
## Why preparation belongs in the pipeline | concept | 2 | 6
Someone scales the whole dataset, then runs cross-validation on the model. Explain what leaks here, how large the effect is, and how a pipeline object solves it.
### Answer
The average and spread were computed over all rows, including those that later serve as the test. So the training part knows something about the test part. With simple scaling and a lot of data the effect is tiny. With target encoding, feature selection or oversampling, the same mistake can invent a great model out of nothing. A pipeline object joins preparation and model: in each fold it learns the preparation on the training part only and just applies it to the test part. You get it right without having to think about it each time, and at the end you have one object to save.
### Follow-ups
- What exactly goes wrong with oversampling before the split?
- Which steps may you do before the split?
### Common wrong answers
- "Scaling does not use the target, so nothing leaks." Something does, though usually little.
- "Do the split first, then it is fine." In cross-validation you split five times.
## When do you train again? | tradeoff | 3 | 8
A fraud model gets worse over time. Options: every night, once a month, or when a measurement drops. Compare them and choose, considering that the true labels arrive after 30 days.
### Answer
Every night is current, but with labels that are 30 days late you learn from old cases, and each release carries a risk. Once a month is calm and may miss a new pattern for weeks. Training when a measurement drops sounds ideal, but the measurement also comes 30 days late. A mix is sensible: train weekly with automatic checks and release only if the new model wins on recent data. Between trainings, watch what is known at once: the distribution of inputs and scores, and the share of flagged cases. For sudden new patterns keep rules that a person can add in an hour, because no training is that fast.
### Follow-ups
- How do you treat the cases you blocked, whose truth you never learn?
- On which data do you compare the old and new model?
### Common wrong answers
- "As often as possible." With faulty data you then release the fault every night.
- "When the inputs drift." Inputs can shift without the model getting worse, and the other way round.
## A failed step at night | design | 3 | 8
A pipeline with the steps load, clean, features, train and release breaks off at 3 a.m. in the fourth. How should it be built so that it can simply be started again in the morning?
### Answer
Each step reads fixed inputs and writes its result to a new place, named by date and version. It only becomes visible when complete, for example by renaming at the end. Then a repetition gives the same result and does no harm. Steps that are finished are recognised by their inputs and skipped, so the run continues with training. Temporary faults such as a network error are repeated automatically, and faults in the data stop with a clear message. The release is its own step with a check, and until then the old model keeps running. Pass the date as a parameter and never use "today", or the repetition in the morning processes the wrong day.
### Follow-ups
- What happens if two runs overlap?
- How do you compute the last 30 days again after correcting a fault?
### Common wrong answers
- "Start from the beginning, it is only a few hours." Until the loading has already deleted yesterday's data.
- "Catch the error and go on." Then the release is based on half a training run.
## Bring a new model to users safely | design | 3 | 9
The new model is better in offline tests. Describe the way to 100 percent of the traffic, and what each stage can show that the previous one could not.
### Answer
Offline test: is it better on known cases? Shadow mode: it receives real requests, and its answers are only recorded. This shows load, latency, errors and differences without any risk, but not how users react. Small share, 1 to 5 percent: do users behave differently, with automatic rollback if limits are broken. Then an experiment with 50 percent, long enough for the business figure. Then everyone, with the old model ready for some weeks. Rolling back is a switch and not a new release, and has been tried beforehand. Model, features and threshold are changed together as one version, since a new model with an old threshold is a common fault.
### Follow-ups
- What does shadow mode not show for a recommendation system?
- Who decides on the next stage?
### Common wrong answers
- "Offline it is better, so release it." Offline does not know the load, or how users respond.
- "5 percent of the users for an hour." Whoever comes in that hour is not all your users.
## Notebook, script or platform? | tradeoff | 2 | 6
A team of three has one model that is trained monthly. Someone suggests a full ML platform with a feature store, a registry and orchestration. What do you suggest instead, and when would you change your mind?
### Answer
A script in Git with a settings file, started by the existing scheduler or build system. The data gets a version, and the results and the model go to a storage place with date, commit and scores. Add tests for the data and a release after a comparison. That covers what matters: it can be repeated, traced and undone. A platform costs weeks to set up and someone to look after it. Change your mind when several models share the same features, several teams get in each other's way, training needs many dependent steps, or an auditor asks for evidence you collect by hand. Introduce the part that solves the present problem and not everything at once.
### Follow-ups
- Which part would you introduce first?
- What must the script do so that a move later is easy?
### Common wrong answers
- "Do it properly from the start." With one model you maintain the platform more than the model.
- "The notebook works." Until its author is on holiday.

# phases/10-llms-from-scratch/03-data-pipelines
## Find near-duplicates among a billion documents | design | 4 | 10
Exact duplicates are easy. How do you find documents that are 90 percent the same among a billion, and why is it worth the effort?
### Answer
Comparing all pairs is impossible: about 5 × 10¹⁷. Split each document into short overlapping word sequences and compute a MinHash signature of, say, 128 values. The share of equal values estimates the Jaccard similarity. Then divide the signature into bands. Documents that agree completely in one band land in the same bucket, and only those are compared. The number of bands sets the similarity from which pairs are found. From each group keep one document. It is worth it because repeated texts are learned by heart, waste computing time, and make tests look too good if a test text was also in the training data.
### Follow-ups
- What changes if you use more bands with fewer rows each?
- Which duplicates would you keep on purpose?
### Common wrong answers
- "Compare a hash of each document." One changed date gives a completely different hash.
- "Use embeddings and find neighbours." It finds the same topic, not the same text, and costs far more.
## Filters that remove the wrong text | debug | 3 | 8
After stricter quality filters the model writes cleaner English but is worse at code and in Hindi. Explain how filters cause this, and how you would have noticed earlier.
### Answer
Filters are built on what clean English prose looks like: share of letters, length of lines, stop words, or a classifier trained on encyclopaedias. Code has many symbols and short lines, and Hindi has other characters and often a worse language detection, so both look like rubbish. Before the training, count how much each filter removes per language, source and type of text, and read samples of what was removed, not only of what was kept. Then use separate thresholds or separate paths for code and for each language. Train small models with and without the filter, and compare them by area instead of with one overall score.
### Follow-ups
- What does a filter trained on "good" text do to dialects?
- How many removed documents do you have to read?
### Common wrong answers
- "Add more Hindi data." It goes through the same filter.
- "The model is too small for everything." It was the same size before.
## Pack sequences without mixing documents | concept | 3 | 8
Documents have between 50 and 5,000 tokens, and the training length is 2,048. Compare padding and packing, and explain what has to be observed when packing.
### Answer
With padding each document takes a row of its own, and a text of 50 tokens wastes 1,998 positions. With short texts most of the computation goes into nothing. Packing puts several documents one after another, separated by an end token, so nearly every position is used. To observe: without a further measure, a document can look at the one before it, so either limit attention to the same document with a block mask and restart the positions, or accept it, which many pre-training runs do. For fine-tuning with question and answer, the separation matters more. Long documents are cut into pieces, best with their order kept.
### Follow-ups
- Why is the loss at the first token of a document special?
- How do you calculate the share of wasted positions?
### Common wrong answers
- "Cut all documents to the shortest length." You throw away almost everything.
- "Padding costs nothing because it is masked." It is masked in the loss and still computed.
## Does the data loader keep up? | estimate | 3 | 8
A GPU node trains at 400,000 tokens per second. A tokenizer process manages 1.5 million characters per second. Can you tokenize during training, and what do you do instead?
### Answer
With about 4 characters per token, one process gives some 375,000 tokens per second. One would almost be enough, and four would give a reserve, so it is possible. It is still wasteful: with several epochs or trials you compute the same thing each time, and a slow moment makes expensive GPUs wait. It is better to tokenize once and store the token IDs as compact arrays, with 2 bytes per token for a vocabulary under 65,536. Training then reads 0.8 MB per second per node, which any disk manages. Measure it: if the GPU waits for data, the time per step falls when you repeat the same batch over and over.
### Follow-ups
- What do you have to do again when the tokenizer changes?
- How much storage do 1 trillion tokens need?
### Common wrong answers
- "Tokenization is always the bottleneck." Work it out. Here it is not.
- "Raise the number of loader processes until it works." First measure whether the loader is the cause at all.
## Test questions in the training data | concept | 3 | 7
A new model beats a well-known benchmark by ten points. A colleague suspects contamination. How does it come about, how do you test for it, and what do you do beforehand in your own pipeline?
### Answer
Benchmarks are on the web, together with solutions and discussions, so a crawl collects them. The model then partly recalls the answers. Test by searching the training data for long shared word sequences from the questions, by comparing the score on reworded or newly written questions of equal difficulty, and by checking whether the model completes the original question from its first half. In your own pipeline, remove documents that share, for example, 13 or more consecutive words with a test set, and document it. Reworded and translated copies still slip through, so keep a private test set that was never published.
### Follow-ups
- Is it contamination if only the question is included, without the answer?
- What do you do if you only notice it after the training?
### Common wrong answers
- "We did not include the benchmark on purpose." The crawler did not ask you.
- "Ten points show how good the model is." First show it on questions that it cannot know.
## More data or a larger model? | tradeoff | 4 | 9
You have a fixed computing budget. Explain with the Chinchilla result how to divide it, and why many teams deliberately deviate from it.
### Answer
The computation is roughly 6 × parameters × tokens. For a fixed budget, Chinchilla found the lowest loss with about 20 tokens per parameter, so model and data should grow together: four times the budget means about twice the size and twice the data. Earlier models had been too large and had read too little. But this minimises only the cost of training. A model that is used billions of times costs more in operation, so a smaller one is trained far longer, with 100 or more tokens per parameter: worse per training hour, cheaper per answer. The limit is then good data, because repeated reading brings less and less.
### Follow-ups
- How does the calculation change if you do not have enough data?
- What does the rule say about fine-tuning?
### Common wrong answers
- "20 to 1 is always the best." For the training budget. Not for the total cost.
- "More parameters are always better." At a fixed budget they then read too little.

# phases/00-setup-and-tooling/04-apis-and-keys
## A key was pushed to GitHub | debug | 1 | 6
You notice that your API key went into a public repository an hour ago. What do you do, in which order, and what is useless?
### Answer
Revoke the key at the provider first, right away. Bots search new commits within minutes, so assume that it is already known. Then create a new one and put it where it belongs. Check use and cost since the commit and report anything unusual to the provider and your team. Only then clean the repository. Deleting the file in a new commit is useless on its own, since the history keeps it, and even a rewritten history does not reach copies and forks. Prevent it next time: `.env` in `.gitignore`, a check before each commit that searches for keys, and the platform's own protection switched on.
### Follow-ups
- How do you replace a key without an interruption for users?
- What limits would have kept the damage small?
### Common wrong answers
- "Quickly make the repository private." Whoever has the key still has it.
- "Delete the commit and hope." The key is valid until you revoke it.
## Where the key lives in five situations | concept | 2 | 6
Where do you keep an API key on your laptop, in continuous integration, on a server, in a mobile app and in a notebook that you share?
### Answer
Laptop: in the system's keychain or an environment variable from a file that Git ignores. Continuous integration: in the platform's secret store, handed only to the jobs that need it and not to builds from strangers' forks. Server: in a secret manager, loaded at start with the machine's own identity, so that no key lies in the image. Mobile app: not at all, since anyone can take the app apart. It calls your server, which holds the key and checks the user. Notebook: read it from the environment or ask for it, and clear the outputs before sharing. The common rule: the key is never in the code, and as few places as possible know it.
### Follow-ups
- Why is an environment variable not perfect either?
- How often do you replace keys, and how do you make that easy?
### Common wrong answers
- "Hide it in the app by encoding it." Base64 is a way of writing and no protection.
- "One key for everything is easier." When it leaks, everything stops at once.
## Handle errors from the API properly | design | 2 | 7
Your script calls a model API 10,000 times. Decide for the status codes 400, 401, 429, 500 and for a timeout: try again, stop or go on? Describe the retrying.
### Answer
400: the request is wrong, so note it and go on with the next one. 401: the key is wrong, so stop everything, because all others will fail too. 429: too fast, so wait as long as the `Retry-After` header says and lower the rate. 500 and timeout: usually temporary, so try again up to about five times. The waiting time doubles each time, with a random part so that many processes do not return at the same moment. Limit the number of parallel requests. Save each result at once with its input, so that after a crash you only do what is missing. At the end, report how many failed, and which.
### Follow-ups
- What do you do if 429 means "monthly budget used up"?
- Is repeating a timeout always harmless?
### Common wrong answers
- "Catch every error and try again." A 400 fails five times, and a 401 fifty thousand.
- "Wait a fixed second." A hundred processes then all come back after a second.
## Estimate a job before you start it | estimate | 2 | 7
You want to classify 50,000 reviews of 200 tokens each. The instruction has 500 tokens and the answer 10. The price is $1 per million input and $5 per million output tokens. What does it cost, and how do you make it cheaper?
### Answer
Input: 50,000 × 700 = 35 million tokens, so $35. Output: 50,000 × 10 = 0.5 million, so $2.50. Together about $37.50. Most of it is the instruction, sent 50,000 times. Put ten reviews into one request: then it is 50,000 × 200 plus 5,000 × 500, or 12.5 million, about $12.50 for the input. Check that quality holds and that each answer belongs to the right review. A batch interface is often half the price if the result may take hours. Test everything with 100 reviews first: that costs a few cents, and shows real token counts and errors in the answers.
### Follow-ups
- What are the risks of putting ten in one request?
- When would you train a small classifier of your own instead?
### Common wrong answers
- "50,000 × 200 tokens, so $10." The instruction is sent every time.
- "It is cheap, just start it." With a fault in the parser you pay twice.
## Library or plain HTTP? | tradeoff | 1 | 5
You can call a model through the provider's library, with plain HTTP or through a framework that supports many providers. When do you use which?
### Answer
The provider's library for most things: it has types, retries, streaming and sensible time limits, and new functions appear there first. Plain HTTP to understand what happens, for languages without a library, or in tiny programs. It is worth doing once by hand, because then you can read the errors. A framework for many providers if you really change between them, and it often offers only what all have in common. In any case, put your own thin function around it, such as `ask(messages)`, so that the rest of the program does not know who answers. Then changing is an hour of work, and tests can replace it.
### Follow-ups
- What belongs in this function besides the call?
- What does the framework hide from you when something goes wrong?
### Common wrong answers
- "Always the framework, to stay independent." You are then dependent on the framework.
- "HTTP is faster." The network and the model take almost all the time.
## The reply arrives in pieces | concept | 2 | 6
Explain what happens when an API streams its reply, why it feels faster although it takes as long, and which three things you must handle that a normal reply does not need.
### Answer
The connection stays open, and the server sends small events with pieces of text as soon as they are generated. The first words appear after half a second instead of after ten, so the user can start reading, although the end comes at the same time. You must handle: pieces that are cut anywhere, even in the middle of a character or of JSON, so collect them before you process them. A break in the middle, where you have half a reply and must decide whether to keep or repeat it. And cancelling: if the user leaves, close the connection, or you may go on paying for tokens nobody reads. The number of tokens often comes only in the last event.
### Follow-ups
- When is streaming pointless?
- How do you show a tool call that arrives in pieces?
### Common wrong answers
- "Streaming makes the model faster." Only the first word comes sooner.
- "Each piece is a word." It can be half a word or several.
