# phases/14-agent-engineering/47-outcomes-before-output
## Find the solution hiding in the goal | concept | 2 | 6
Which of these are outcomes, and which are solutions in disguise? "Launch an AI chatbot", "Customers get a correct answer within two minutes", "Use RAG on our documents", "Fewer new hires ask the same payroll question". Rewrite the disguised ones.
### Answer
The second and fourth are outcomes: they describe a change for someone and can be true without any particular technology. "Launch a chatbot" and "use RAG" are solutions. Ask "so that what?" until a change for a person appears: "so that customers do not wait two days for a delivery date" or "so that engineers find the current runbook during an incident". A test: could two quite different solutions both reach it? If only one fits, the goal still contains the solution.
### Follow-ups
- What do you do if the sponsor insists on the chatbot?
- Can a solution ever be a fair requirement?
### Common wrong answers
- "Launching is measurable, so it is an outcome." It is measurable output. Nobody may be better off.
- "RAG is just the way we say it." It has already ruled out fixing the documents.
## Write the outcome frame for a vague request | design | 3 | 10
The head of support says: "We need AI for our tickets." You have one hour with them. What do you ask, and what is on the page at the end?
### Answer
Ask for the last concrete case, not for wishes: which ticket hurt this week, who handled it, what did they do step by step, what did it cost? On the page: who is affected and in which situation, what happens today with a figure, what should be different, by how much and by when, what must not get worse, and what is out of scope. For example: "Agents spend 6 of 14 minutes per ticket searching for the order history. We want under 2, without more wrong replies. Refund decisions are not part of this." No tool is named. Both of you sign off on the wording.
### Follow-ups
- What if there are no figures for today's state?
- How do you handle three different answers from three people?
### Common wrong answers
- "Ask which features they want." You get a list of solutions.
- "Show a demo to get the conversation going." From then on they talk about the demo.
## What you will not do | concept | 2 | 5
A plan for an email assistant has a goal and a budget but no non-goals. Name three that you would add, and explain what they prevent.
### Answer
For example: "It does not send anything without a click", which prevents a debate about autonomy halfway through. "It does not answer legal letters", which keeps out the rare, dangerous cases that would take most of the effort. "It supports English only in the first version", which stops the test set from doubling silently. A good non-goal is something a sensible person might expect. "It will not book flights" helps nobody. Give the reason too, so that later you can tell whether it still holds.
### Follow-ups
- How does a non-goal differ from a constraint?
- Who may move something out of this list?
### Common wrong answers
- "Non-goals are negative and slow us down." They save the discussions you would otherwise have three times.
- "Everything not mentioned is out of scope." Each reader assumes something different.
## An agent optimised the wrong thing | debug | 3 | 8
A team was told to reduce the time per support ticket. The agent now closes tickets quickly, the average has halved, and customers are angrier. Where did it go wrong, and how do you rewrite the goal?
### Answer
The goal named a stand-in, not the result for the customer. Closing without solving improves the figure. Go back to the outcome: the customer's problem is solved, without having to write again. Measure the share solved without a second contact within seven days, and keep the time per ticket as a second figure. Add limits that must not get worse, such as satisfaction and wrong promises. Then test the wording: how could someone meet this goal and still do harm? If you find an easy way, the agent will find it too.
### Follow-ups
- How could the new figure be cheated?
- Who should have noticed this earlier, and by what?
### Common wrong answers
- "The agent misunderstood the instruction." It carried it out precisely.
- "Forbid it to close tickets quickly." It finds the next shortcut to the same figure.
## Say no with an outcome | tradeoff | 4 | 8
Management wants an autonomous agent for all contract negotiations by the summer. You think a tool that marks unusual clauses would achieve more. How do you make the case?
### Answer
Begin with the result both of you want and not with your doubts: contracts are signed sooner without bad terms. Show with figures where the time goes, for example that of 18 days only 2 are negotiation and 11 are waiting for legal review. Then compare both options by outcome, time to the first proof, worst case and what you would learn. The marking tool shortens the 11 days, can be tested in four weeks, and a mistake is caught by the lawyer. It is also the first step towards the agent. Name the evidence that would make you change your mind, and let them decide.
### Follow-ups
- What if they decide on the agent anyway?
- How do you act if your own figures are weak?
### Common wrong answers
- "Explain that the technology is not ready." That is a debate about technology that you may lose next quarter.
- "Agree and build the small tool quietly." The disappointment comes in the summer, with your name on it.

# phases/14-agent-engineering/48-discover-the-real-workflow
## The handbook and the reality | concept | 2 | 6
The process document shows seven steps for approving an invoice. You watch someone do it and count twelve, two of them in a private spreadsheet. Which version do you build for, and what do you write down?
### Answer
Build for reality, after you understand why it differs. Write each step with who does it, what they look at, what they decide and how you know: seen, reported or assumed. The spreadsheet is the most valuable find, because it does something the official system cannot, such as remembering which supplier needs a second check. If you automate the seven steps, this knowledge is lost and the agent makes the mistakes the spreadsheet prevents. Watch a second person as well, to tell a habit from a need.
### Follow-ups
- What if management does not know about the spreadsheet?
- How many people do you have to watch?
### Common wrong answers
- "Build what the document says, it is approved." Nobody works like that.
- "Copy all twelve steps." Some exist only because of the old system.
## Prepare a workday observation | design | 2 | 7
You can watch a claims handler for two hours. What do you prepare, what do you ask while they work, and what do you leave for afterwards?
### Answer
Ask in advance for real, ordinary work and not a demonstration, and clear up what you may see and note. While they work, mostly keep quiet and note the time, the screens they change between, the places where they hesitate, copy something or ask someone. Ask only short questions about the moment: "What did you just look at?" Afterwards go through the notes together: what was unusual today, what happens at month end, what goes wrong, who else has to agree? Mark every line as seen or told. Show them your picture of the process at the end and let them correct it.
### Follow-ups
- How does your presence change what you see?
- How do you capture rare but important cases?
### Common wrong answers
- "Send a questionnaire, it reaches more people." People describe the rule and not the exception.
- "Let them explain while they work." It turns into a presentation.
## Where does the decision really happen? | debug | 3 | 8
An agent prepares credit decisions. The clerk clicks "approve" on 99 percent of the suggestions within four seconds. On paper a person decides. What does this tell you, and what do you change?
### Answer
The decision has moved to the agent without anyone deciding that. In four seconds nobody checks anything, so the person is there only for the record, and probably cannot explain a refusal either. First find out whether the suggestions are really so good: check a sample thoroughly. Then divide the cases: let clear, low-risk ones through automatically by an agreed rule with spot checks, and give the clerk fewer cases, with the reasons, the doubts and the missing data. Place a known wrong suggestion among them now and then to see whether anyone notices. And clarify who has the authority, in writing.
### Follow-ups
- What would you show the clerk instead of a suggestion?
- What if the law requires a person to decide?
### Common wrong answers
- "99 percent approval shows the quality of the agent." Or that nobody is looking.
- "Force a waiting time of 30 seconds." They will wait 30 seconds and click.
## Hidden state between two teams | concept | 3 | 7
Sales hands an order to operations. An agent that takes over this step fails at every fifth order. The form is complete. Where might the missing information be, and how do you look for it?
### Answer
It is in places that no form shows: a chat message such as "this customer always wants delivery before ten", a call, or the experience of the person who has handled the customer for years. Take the failed orders and ask the people who would have done them right: "How did you know that?" Follow the answer to its source. Then decide for each piece whether it becomes a field in the form, a rule, or a reason to pass the order to a person. The agent should also be able to say "information is missing" instead of guessing, because then each failure shows you the next gap.
### Follow-ups
- What do you do with knowledge that only one person has?
- How do you prevent the new form from getting 60 fields?
### Common wrong answers
- "Give the agent access to all chats." It finds many statements and does not know which are still true.
- "Improve the prompt." The information is not there at all.

# phases/14-agent-engineering/49-map-assumptions-and-risk
## List what must be true | design | 2 | 8
The plan: an assistant that writes replies to job applicants. Turn it into assumptions that could be wrong, and sort them by kind.
### Answer
Value: recruiters lose real time with replies, and applicants would like a faster one. Use: recruiters will read and send the drafts instead of rewriting them. Technology: the model hits the right tone and invents no reasons for a rejection. Data: the needed notes exist and may be used. Risk: a reply cannot be read as discrimination, and the legal department agrees. Business: the time saved is worth the running cost. Write each as a sentence that a test could show to be false. "The AI is good enough" is too vague. "Recruiters send 7 of 10 drafts with small changes at most" can be tested.
### Follow-ups
- Which one would end the project if it were wrong?
- Which can you check without any code?
### Common wrong answers
- "The main question is whether the model can do it." It is usually the easiest to answer.
- "List the tasks and estimate them." Tasks assume that the plan is right.
## Score the risk in three parts | concept | 3 | 7
Why should you rate impact, uncertainty and how hard something is to undo separately, instead of giving one risk mark? Show it with two assumptions that would get the same mark.
### Answer
"The model understands our product names" could be quite wrong, but can be tested in an afternoon and corrected at any time. "We may store applicants' data for two years" is probably right, but if not, the damage is large and cannot be undone. A single mark puts both in the middle. Separated, you see what to do: with high uncertainty and easy undoing, just try it. With low uncertainty and no way back, get confirmation before you act. High on all three comes first, before anything is built on it.
### Follow-ups
- How do you stop people from giving everything a medium score?
- How do you use the scores when two people differ widely?
### Common wrong answers
- "Multiply the three and sort." The product hides exactly the difference you separated.
- "Probability times damage is enough." It does not say whether you can go back.
## Everyone wants to start with the interface | tradeoff | 3 | 7
The team has two weeks. Most want to build the interface, because it shows progress. The least certain point is whether the scanned forms can be read at all. How do you decide, and how do you keep the team with you?
### Answer
Start with the forms: if they cannot be read, the interface is wasted, while the reverse is not true. This does not need two weeks. Take 50 real forms, including the bad ones, read them with an existing model, compare with values typed by hand, and set beforehand what accuracy is enough. That is two or three days for one or two people. Show the result as progress: "we now know that 80 percent work and handwriting does not". In the meantime the others can sketch the interface on paper, which also tests an assumption and costs little.
### Follow-ups
- What do you do if the result is 70 percent?
- Why should the threshold be set beforehand?
### Common wrong answers
- "Do both in parallel to save time." If it fails, you saved nothing and have code that nobody wants to give up.
- "The interface first, so that management stays calm." They will be less calm in week six.
## Test an assumption without building | design | 3 | 8
You assume that shop customers would let an assistant put together their weekly order. How do you test this within a week, with almost no code?
### Answer
Let a person play the assistant. Ask fifteen customers for their usual orders, write the suggestion by hand and send it as the later product would. Measure what they do and not what they say: do they accept it, what do they change, do they order again the following week? Set the limit beforehand, for example that at least eight of fifteen accept with no more than two changes. You also learn why they refuse. Tell them that it is a trial. It does not show whether a model can produce such suggestions, so test that separately with the orders you have collected.
### Follow-ups
- What does this trial not show about daily use?
- What would you do with a result of seven out of fifteen?
### Common wrong answers
- "Ask them whether they would use it." Most politely say yes.
- "Build a small version first." In that week you learn about your code and not about the customers.
## When an assumption turns out to be wrong | concept | 2 | 6
A test shows that users do not want automatic replies. The project has been running for two months. What do you do with the result, the plan and the list of assumptions?
### Answer
Write down what you tested, with whom, what came out and what follows from it. Replace the assumption on the list with this finding, so that nobody brings it up again in three months as an open question. Check which other assumptions and which parts of the plan rested on it. Then make a decision: stop, change direction or test again, with a reason. Perhaps users reject sending automatically but like drafts, which is a new assumption that needs its own test. The two months are spent in any case. The question is only what the next two are worth.
### Follow-ups
- How do you tell a refuted assumption from a badly made test?
- How do you report this to the sponsor?
### Common wrong answers
- "The users just need to get used to it." That is a new assumption, and without evidence.
- "We have invested too much to stop." The money is gone whichever way you decide.

# phases/14-agent-engineering/50-choose-the-smallest-testable-slice
## Cut through all the layers | concept | 2 | 6
A team plans first the database, then the interface, then the model. After six weeks there is nothing to test. Explain a better cut using an assistant for expense reports.
### Answer
Do not cut by layers, but make one narrow path from start to end that someone can really use: one type of receipt, such as taxi, in one currency, for five colleagues. The photo goes in, the amount and date come out, and a person confirms. Behind it there may be a table and a script. After a week you know whether the amounts are right, whether the photos are good enough, and whether the colleagues use it. Each of these can change the plan. A finished database can only confirm that a database is possible.
### Follow-ups
- Why taxi, and not the simplest type of receipt?
- Which parts would you throw away afterwards?
### Common wrong answers
- "Build the foundation first, then it goes faster." You are laying it for a house nobody has seen.
- "A slice is a prototype of the interface." If nothing happens behind it, it tests only the look.
## The slice that leaves out the hard part | debug | 3 | 7
A pilot of a contract checker ran perfectly. In real use it fails. The pilot used clean PDF files and standard contracts. What was wrong with the slice, and how do you spot such a mistake beforehand?
### Answer
The uncertainty was not in the standard contracts but in the scanned ones, the special clauses and the attachments. The pilot left out exactly what could have failed, so its success was certain from the start and taught nothing. Before each slice ask: which result would make us change the plan, and can this trial produce it? If not, it is a demonstration. A better slice would have few contracts, but chosen at random from the last month, including the ugly ones. It may be narrow in scope, but not in difficulty.
### Follow-ups
- How do you choose the examples without favouring anyone?
- What do you tell a sponsor who wants a success story?
### Common wrong answers
- "The users supplied bad files." These are the files.
- "The pilot was too small." A larger pilot with clean files would have shown the same.
## Choose between three first slices | tradeoff | 3 | 8
For a medical appointment assistant there are three proposals. A: it answers questions about opening hours. B: it suggests appointments and a receptionist confirms. C: it books on its own. Which one first, and why?
### Answer
B. The great uncertainties are whether it understands patients' wishes and whether its suggestions fit the rules of the practice. B tests both with real requests, and each mistake is caught before it has effects. A is safe but proves almost nothing, since opening hours are already on the website. C teaches the most and does the most harm when it fails: a wrongly booked patient. B also collects the data that C needs: how often does the receptionist change the suggestion, and why? Set beforehand from which share of unchanged suggestions you would talk about C.
### Follow-ups
- What would make A the right first step after all?
- How do you prevent the receptionist from confirming without looking?
### Common wrong answers
- "A, always start with the easiest." Easy and informative are two things.
- "C, or we will never know whether it works." B shows it without a patient standing at the door.
## Define when the trial is over | design | 2 | 6
A trial with an assistant for the sales team has "been running well" for four months. Nobody decides anything. What should have been set before it started?
### Answer
The question it answers: "Do sellers save at least 30 minutes a day on quotes?" The measure and how it is collected. A limit for "continue", one for "stop", and what happens in between. An end date, a number of cases and a person who decides. And what happens to the data and the access when it is over. Without this, any result can be read as "promising", and the trial slowly becomes a system that nobody has approved or maintains. For the current case: set these points now, look at the data so far and decide within two weeks.
### Follow-ups
- What do you do if the result lies exactly in between?
- Who should not be the one to decide?
### Common wrong answers
- "Let it run until the picture is clear." After four months it will not become clear by itself.
- "It does no harm." It costs money, binds people and holds customer data.
## Choose reversible steps | concept | 3 | 7
Your team can either connect the agent to a copy of the customer database or give it write access to the real one. Someone says the copy is a detour. What do you answer?
### Answer
The question is what we want to learn, and what a mistake costs. On the copy we see whether the agent makes the right changes: let it work through a day's real requests, and compare its changes with what the staff did. A mistake costs nothing and can be repeated as often as we like. On the real database we learn the same, with real damage. The copy does not show everything, such as other systems reacting to a change, so a second step follows: write access for a few harmless fields, with a log and a way back. The detour is a few days. A wrong change in 40,000 records is longer.
### Follow-ups
- What must be done to the copy before you use it?
- When is going straight to the real system justified?
### Common wrong answers
- "We have backups." They bring back yesterday and lose today's orders.
- "Test with invented customers." They do not have the strange records that cause the trouble.

# phases/14-agent-engineering/51-write-specifications-that-preserve-judgment
## Too tight, too loose | concept | 2 | 7
Two specifications for the same task. One gives file names, function names and the order of steps. The other says "make the search better". Both lead to bad results. Explain why, and describe what belongs in between.
### Answer
The first makes decisions the author could not judge from the desk: the agent follows a plan that does not fit the code, and cannot say so. The second leaves everything open, including what "better" means, so the agent chooses the easiest reading. In between: the outcome ("someone who mistypes a product name still finds it"), what must not change (response under 300 ms, existing links work), two or three examples with the expected result, what is not wanted, and how it will be proved. File names and structure stay free, because they are cheap to change and the agent sees the code.
### Follow-ups
- When is a file name rightly part of a specification?
- What should the agent do if a requirement cannot be met?
### Common wrong answers
- "The more detail the better." Each wrong detail is carried out just as precisely.
- "A good agent works out what is meant." It works out something, and you find out afterwards.
## Locked, bounded or free | design | 3 | 8
An agent is to add a payment method. Sort these decisions: the provider, the names of internal functions, the text of the error messages, whether to store card numbers, and how often to retry.
### Answer
Locked: the provider, because of contracts, and that no card numbers are stored, because of law and security. Bounded: retries, for example at most three and never without an idempotency key, and the error messages, which must state the next step and contain no internal details, while the wording is free. Free: internal names, following the style of the code. The rule: the harder something is to undo and the more it affects people outside, the tighter it is. Write it as three short lists. The agent then knows where it may decide, and where it must ask.
### Follow-ups
- What if the agent finds a good reason against a locked point?
- Who checks that the limits were kept?
### Common wrong answers
- "Have everything approved to be safe." You then approve function names and overlook the card numbers.
- "Security is obvious." It is not in the specification, so it is not checked either.
## Examples that teach the wrong thing | debug | 3 | 7
The specification for a date parser has three examples, all from January. The agent delivers code that passes all three and fails on 31 April and on other languages. Whose mistake is it, and how do you choose better examples?
### Answer
The specification was at fault: the examples were all alike, so they left open what happens at the edges. Choose examples by the decisions they settle: a normal case, one on each side of a limit, an invalid entry with the desired reaction, and one that looks similar and should not count. For the parser: 5 January, 29 February in a leap year and in a normal one, 31 April with an error, and "next Friday" as explicitly not supported. Say as well that these are examples of a rule, and state the rule. Keep a few cases back and test with them afterwards.
### Follow-ups
- How many examples are too many?
- What do the cases you kept back show?
### Common wrong answers
- "The agent should have thought of it." Perhaps, but it could not know whether an error or a correction was wanted.
- "Give fifty examples." Fifty from January do not help either.
## When does the agent have to stop and ask? | tradeoff | 3 | 7
One agent asks twelve times during a task. Another never asks and deletes a table. Write the rule that lies between, with examples of both sides.
### Answer
Stop when something is hard to undo, affects people outside, costs a lot, widens the scope, or when two requirements contradict each other. Examples: deleting data, sending something, changing a public interface, adding a new dependency with a licence. Otherwise decide, continue and note the decision in the final report: names, structure, an extra test, a small fault right beside the work. If a question comes up, collect it, propose an answer and carry on with the parts that do not depend on it. The rule needs enforcement for the dangerous group: the agent has no right to delete tables, so it has to ask.
### Follow-ups
- How do you recognise that the rule is too strict?
- What belongs in the note about a decision?
### Common wrong answers
- "Ask whenever unsure." It is always a little unsure.
- "Never ask, review at the end." The table is gone by then.

# phases/14-agent-engineering/52-design-success-metrics
## From the goal to three figures | design | 2 | 8
Goal: new staff find answers in the internal wiki by themselves. Derive one main measure, two that must not get worse, and explain what each one could hide.
### Answer
Main measure: the share of questions from new staff that are settled without asking a colleague, taken from a short weekly survey and the number of questions in the help channel. It could hide that they give up and ask no one. Must not get worse: the correctness of the answers, checked on a sample of 50 a month, and the time until someone has a usable answer. The first catches quick nonsense, and the second a search that technically succeeds after 20 minutes. Clicks and questions asked are not on the list: they rise when the tool is good, and also when it is bad.
### Follow-ups
- What was the figure before the start, and how do you get it?
- How would you notice that people give up?
### Common wrong answers
- "Number of users per day." With a new and compulsory tool it always rises.
- "Satisfaction with the answer." People are also satisfied with wrong answers that sound good.
## Set the limit before you look | concept | 2 | 6
After the trial the figure is 14 percent better. The team is pleased and calls it a success. Nobody had set a target. Why is that a problem, and what should have been written down?
### Answer
Without a limit every result is a success: with 14 percent we celebrate, and with 3 percent we would say "a first step". Afterwards people also choose the period, the group and the figure that look best, usually without meaning to. Write down beforehand: the figure and its source, the direction, the limit from which it pays off, the period, who is included and which decision follows. The limit comes from cost and benefit: if running it costs as much as 20 percent saves, then 14 is a failure. Changes afterwards are allowed, but marked as such.
### Follow-ups
- How do you find the limit when you have no experience?
- What do you do with an interesting result that you did not plan for?
### Common wrong answers
- "14 percent is clearly good." Compared with what, and at what cost?
- "Targets put pressure on the team." They mainly protect it from fooling itself.
## The figure improves and nobody benefits | debug | 3 | 8
The assistant "saves 40 minutes a day", according to the survey. Output, overtime and waiting times have not changed. How do you explain it, and what do you measure next?
### Answer
Several explanations: people estimate time badly and like the tool. The time saved is lost again in checking and correcting. It is spread over many small pieces that cannot be used. Or the bottleneck lies elsewhere, so that work now waits at the next desk. Measure the whole path and not the single step: the time from the request to the finished result, including rework, for a group with and one without the tool. Ask some people what they did with the 40 minutes. If the bottleneck is elsewhere, the tool is perhaps good and in the wrong place.
### Follow-ups
- How do you form fair groups?
- When is time saved a benefit even if no figure moves?
### Common wrong answers
- "The survey proves the benefit." It proves that people like it.
- "Give it more time." First say what should then change, and why.
## Cost, quality and speed in one decision | tradeoff | 4 | 8
Version A solves 90 percent of cases for 40 cents and in 30 seconds. Version B solves 84 percent for 6 cents and in 5 seconds. Someone suggests a weighted total score. What is wrong with this, and how do you decide?
### Answer
The weights would be made up, and the total hides the question that matters: what does an unsolved case cost? Put it in one unit. If a failure goes to a member of staff for 5 euros, A costs 0.40 + 0.10 × 5 = 0.90 per case, and B costs 0.06 + 0.16 × 5 = 0.86, nearly the same. If a failure costs 20 euros, A wins clearly with 2.40 against 3.26. Then look at the limits: is someone waiting who will leave after 10 seconds? Consider a third way as well: B first, and A only when B is unsure. This often beats both, if B notices when it is wrong.
### Follow-ups
- From which cost of a failure is A better?
- What changes if B's failures go unnoticed?
### Common wrong answers
- "Quality first, so A." With cheap failures you pay almost seven times as much for nothing.
- "Weight quality with 50 percent." Why not 60? The result depends on it.

# phases/14-agent-engineering/53-prototype-pilot-or-production
## Three stages, three questions | concept | 1 | 5
Explain the difference between a prototype, a pilot and production by the question each answers, who uses it and what may go wrong.
### Answer
A prototype answers "can it work at all?". The team uses it, with test data, and it may break at any time. A pilot answers "does it help real people in real work?". A small, informed group uses it with real data, someone watches, and there is a way back to the old process. Production answers "does it work reliably for everyone, without us standing next to it?". Now you need monitoring, an on-call contact, security checks and a plan for faults. The stage follows from the question and the possible damage. The age of the code or the quality of the interface has nothing to do with it.
### Follow-ups
- What must be decided before going from one stage to the next?
- Can you skip a stage?
### Common wrong answers
- "A pilot is an early production version." It has an end and a question. Production has neither.
- "A prototype is badly written code." It is code with a short life and a clear purpose.
## Classify four projects | tradeoff | 3 | 8
Choose a stage for each: a tool that summarises meetings for your own team, an assistant that answers customers about medicines, a test of whether a model can read handwriting, and a chatbot that 300 colleagues have been using for months without anyone being responsible.
### Answer
Meeting summaries: a pilot, small group, real data and little damage, but ask all participants for consent. Medicines: at first a prototype without customers, then a pilot in which a pharmacist approves each answer, because the damage can be great. Handwriting: a prototype, a pure question of feasibility that is over in days. The chatbot: it is production, whatever it is called, because 300 people rely on it. Name an owner, check access and data, set up monitoring, or switch it off in an orderly way. The stage is decided by who depends on it and what can happen.
### Follow-ups
- What is the first thing you do about the chatbot on Monday?
- What would the medicine pilot have to show?
### Common wrong answers
- "The chatbot is a pilot because it was never released." Its users do not know that.
- "Internal means harmless." Colleagues also enter customer data and make decisions with it.
## Write the exit from the pilot | design | 3 | 8
A pilot with an agent for travel bookings ends in four weeks. Write the conditions for production and for stopping. What must exist that a pilot does not need?
### Answer
For production, for example: 95 percent of 200 bookings correct with no serious error, cost per booking below the current one, and users prefer it to the old way. In addition the things that a pilot covered with people: monitoring with alarms, a named team on call, limits on spending, security and data protection approved, a process for wrong bookings, a tested way to switch it off, and support for users. For stopping: a serious error that cannot be ruled out, or less than 85 percent. In between: one extension of four weeks with a named goal. The person who decides did not build it.
### Follow-ups
- Who checks the 200 bookings, and how?
- What often gets forgotten when the pilot's team moves on?
### Common wrong answers
- "If the users are satisfied, we go live." They had the team right beside them.
- "Production is the same with more users." It is the same without you watching.
## Give the agent authority step by step | design | 4 | 9
An agent suggests discounts. In the end it is to give them itself. Design the steps, with the evidence needed for each one and the way back.
### Answer
Step 1: it runs silently alongside, and you compare its suggestions with what sellers really gave. Step 2: it suggests and a person decides, and you count changes and reasons. Step 3: it gives discounts of up to 5 percent to existing customers itself, with a daily limit and a check of a sample. Step 4: higher limits. Before each step the evidence is set: for instance 500 cases with fewer than 2 percent that an expert would reject. The limits are in the discount system and not in the prompt. Moving back happens automatically if the sample gets worse or the total is unusual, and any person in charge can do it without a meeting.
### Follow-ups
- How could customers exploit step 3?
- What do you do if the evidence comes from a quiet season?
### Common wrong answers
- "Start with small discounts and increase if nothing happens." Nobody is looking for what might have happened.
- "The model is new and better, so skip step 2." The evidence belongs to the old version. Collect it again.
## The demo that promised too much | debug | 2 | 6
A demo impressed the management. They want to go live in two weeks. You know that it was tested with ten chosen examples. What do you say, and what do you offer?
### Answer
Say plainly and early what the demo showed and what it did not: "It handled ten cases that we had picked. We do not know how it behaves with ordinary ones." Offer something for the two weeks that is useful: a test with 100 random real cases, or a pilot with five people who check every result. Name what live operation needs and how long that takes, and what would happen if a wrong answer reached a customer. The decision stays with them, but with the right information. For the next demo: show a failure too, and say how the examples were chosen.
### Follow-ups
- What if the answer is "do it anyway"?
- How do you build a demo that raises the right expectations?
### Common wrong answers
- "Work overtime and get it done." In two weeks you can finish the interface but not find out whether it works.
- "Refuse." Without an offer you lose the trust you will need for the next no.

# phases/14-agent-engineering/54-build-the-feedback-ratchet
## Where does the correction belong? | tradeoff | 3 | 8
Four faults: the agent uses an outdated price list, it deletes a file without asking, it writes too formally, and it fails on a type of request that nobody had thought of. Assign each to context, permissions, instructions or the backlog, and give your reasons.
### Answer
The price list is a context fault: the source is out of date, so repair the source and its updating. The deletion belongs in permissions: a sentence in the prompt lowers the chance, but only a block at the tool rules it out. The tone belongs in the instructions, with an example, and in a graded sample. The new type of request goes to the backlog, because someone has to decide whether the agent should handle it at all. Until then it says that it cannot. Each fault also gets a test case, so that the correction does not silently get lost.
### Follow-ups
- Why does almost everything end up in the prompt in practice?
- Who decides on the backlog item?
### Common wrong answers
- "Add four sentences to the prompt." It gets longer, and two of the faults come back.
- "Fine-tune the model with the corrections." The price list changes again next month.
## Remove a safeguard | concept | 3 | 7
A year ago you built a check against wrong currency codes. It costs half a second per request and has not triggered for eight months. May it go? What would you have needed to write down back then?
### Answer
Perhaps, but "has not triggered" has two meanings: the fault no longer occurs, or the check no longer works. Test it with a wrong code. Then see whether the cause is gone, for example because the field is now an enum. If both are fine, switch it to only counting for some weeks and then remove it. Back then you should have written down which incident it answers, who owns it, how it shows that it works, and when it may go, such as "when the tool uses an enum, or after six months without a hit". Without such conditions, safeguards only accumulate, and each one slows the system down.
### Follow-ups
- Which safeguards should never be removed, even if they never trigger?
- How often do you go through the list?
### Common wrong answers
- "Never touch it, it does no harm." It costs half a second a million times.
- "It has not triggered, so delete it." A smoke alarm does not go off either.
## Which fault first? | estimate | 2 | 7
You have one week and three faults. A: 200 times a day, costs a user 10 seconds. B: twice a day, costs a member of staff an hour. C: once so far, a customer saw another customer's data. In which order do you work, and how did you decide?
### Answer
C first, today: one case is enough, since the damage is severe and you do not know how often it happens unnoticed. Then compare the other two in the same unit: A costs 200 × 10 seconds, about 33 minutes a day, and B two hours a day. So B is more expensive although it is a hundred times rarer. Also consider the effort: if A is fixed in ten minutes, do it in between. Frequency alone would have put A first, and gut feeling perhaps as well, because one hears about it daily. For C, look back through the logs too, to see how many it really affected.
### Follow-ups
- What if B can only be fixed with three weeks of work?
- How do you count faults that nobody reports?
### Common wrong answers
- "The most frequent first." You save half an hour a day and leave a data leak open.
- "C happened only once." Once that you know of.
