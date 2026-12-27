import type { SampleSet } from "./index";

/** 체험 모드 예시 결과물 (영어). ko.ts와 같은 내용이고 돈만 달러로 바꿨다 */
export const EN: SampleSet = {
  competitor: { check: "I recalculated the totals and percentages and they are right. All three recommendations trace back to the tables.", text: `## At a glance
**All three shops compete on price. None of them tells you whether the product fits your room.** RoomLane's best opening is size guidance: 33 of 120 bad reviews (28%) said "bigger or smaller than I expected".

## Comparison (folding laundry rack)
| | Shop A | Shop B | Shop C | **RoomLane (proposed)** |
|---|---|---|---|---|
| Price | $21.90 | $27.50 | $19.90 | **$24.90** |
| Shipping | $3.00 | Free | $3.50 | Free over $30 |
| Customer pays | $24.90 | $27.50 | $23.40 | $24.90 + shipping |
| Arrives in | 2-3 days | 1-2 days | 3-5 days | 2 days |
| Size guidance | Numbers only | Numbers only | None | **Search by gap width** |
| Strong point | Wide range | Good photos | Cheapest | Made for small rooms |
| Weak point | Thin descriptions | Expensive | Slow delivery | No reviews yet |

## What 120 bad reviews complain about
| Complaint | Count | Share | What we do |
|---|---|---|---|
| Late delivery | 41 | 34% | Show the arrival date next to the price |
| Size not as expected | 33 | 28% | Enter a gap width, see only what fits |
| Hard to assemble | 22 | 18% | A one-minute assembly video |
| Colour differs from photo | 14 | 12% | Add one daylight photo |
| Other | 10 | 8% | Collect and read monthly |

## Recommendation: three ways to be different
1. **Answer "will it fit next to my washer?" first.** Start each product page with "Fits gaps from 18 cm".
2. **Don't fight on price.** We are $5.00 above Shop C, but a clear size and arrival date give people a reason to pay it.
3. **Get the first 30 reviews early.** Having none is our biggest weakness. Give the first 30 buyers $3 off their next order.

## What we don't know yet
- None of the shops publish sales, so I judged popularity by review counts.
- **To check:** whether Shop B's free shipping is permanent or a promotion.

## Next steps
| Task | Who | Time |
|---|---|---|
| Measure the folded width of 12 products | You | 1 hour |
| Five promo lines that lead with size | Marketing | Today |
| Draft the "search by gap width" screen | Development | 2 days |` },

  persona: { check: "Her actions and the numbers are consistent, and the guesses are marked as guesses.", text: `## First customer: Mia, 27, three weeks after moving
**"Pretty is nice. Fitting in my room comes first."**

| | |
|---|---|
| Home | 20 m² studio, 20 cm gap next to the washer |
| Work | Designer in her second year, home at 8 pm |
| Monthly budget for home goods | About $50 |
| When she shops | 10 pm to midnight, on her phone |
| How she decides | 1. size 2. arrival date 3. review photos 4. price |

## From annoyance to purchase
1. **Annoyed:** her laundry is drying on a chair again.
2. **Searches:** "laundry rack small room", opens three shops.
3. **Gets stuck:** nobody lists the folded width, so she puts the tape measure down and gives up.
4. **Buys:** from the shop that says "fits a 20 cm gap".
5. **Shares:** posts her tidy room. This is the moment to ask for a review.

## What works on Mia, and what doesn't
| Works | Doesn't |
|---|---|
| "18 cm next to the washer is enough" | "Premium lifestyle rack" |
| "Order Wednesday, arrives Friday" | "Fast delivery" |
| "Doesn't fit? Return it within 7 days" | "Best satisfaction ever" |

## Three guesses to test
These are still **guesses**. Five interviews would settle them in two days.
1. She won't buy without a size. Ask: "What did you last almost buy, and why didn't you?"
2. She buys at night on her phone. Ask: "Could we look at the times on your past orders?"
3. Arrival date matters more than price. Ask: "What if it were $3 cheaper but 3 days later?"

## Next steps
- Find five people to interview in moving communities ($5 voucher each)
- Rewrite the first line of every product page as "fits a gap of N cm"` },

  money: { check: "I recalculated every total, percentage and break-even count, and they are right.", text: `## The answer
**Single items leave little. The bundle leaves more than twice as much.** A rack leaves $4.71, while a rack and storage box together leave $10.69, because shipping and ads are paid only once.

## What is left from one sale
| | Rack | Kettle | Slim storage box | **Rack + box bundle** |
|---|---|---|---|---|
| Price | 24.90 | 29.90 | 15.90 | **37.90** |
| Cost of goods | 9.80 | 14.50 | 5.20 | 15.00 |
| Marketplace fee 11% | 2.74 | 3.29 | 1.75 | 4.17 |
| Packing and shipping | 3.90 | 3.90 | 3.90 | 3.90 |
| Returns reserve 3% | 0.75 | 0.90 | 0.48 | 1.14 |
| Ads | 3.00 | 3.00 | 3.00 | 3.00 |
| Total cost | 20.19 | 25.59 | 14.33 | 27.21 |
| **Left over** | **4.71** | **4.31** | **1.57** | **10.69** |
| Margin | 18.9% | 14.4% | 9.9% | 28.2% |

(US dollars. The bundle is $2.90 cheaper than buying both for $40.80.)

## How many sales to break even each month
Fixed costs are $243 a month (shelf rental 150 + shop software 33 + photo props 60).

| If you sell only | Needed |
|---|---|
| Bundles | 23 |
| Racks | 52 |
| Storage boxes | 155 |

## Recommendation
1. **Put the bundle on the first screen.** One a day already covers the fixed costs.
2. **Raise the storage box by $1.** At $16.90 it leaves $2.43 instead of $1.57.
3. **Hold back the kettle.** It ties up the most cash in stock.

## Watch out for
- Ads are set at $3 per sale. Above $5, every storage box loses money.
- Tax is not included. Please check your case with a tax adviser.` },

  copy: { check: "No exaggeration and no numbers we can't prove, and every line fits its space.", text: `## The one line
**Small room. There's still a spot.**

The research showed many complaints about size, so every line below starts there.

## Five Instagram posts
| | First line (on the photo) | Text | Photo |
|---|---|---|---|
| 1 | 18 cm next to the washer | Yes, a laundry rack fits there. Folded, it's as slim as a big book. | Rack sliding into the gap |
| 2 | Chairs are for sitting | Give your laundry its own place. Opens in 5 seconds. | Before and after of a chair |
| 3 | Grab a tape measure first | Measure the gap and we'll show only what fits. | A hand holding the tape |
| 4 | Your first week after moving | After the bed comes storage. We put it in order for you. | Empty room, three boxes |
| 5 | Doesn't fit? Send it back | You have 7 days, so size is no reason to wait. | Opening the parcel |

## Ad test
| | A: size | B: situation |
|---|---|---|
| Headline | A laundry rack for an 18 cm gap | Still drying clothes on a chair? |
| Description | 16 cm folded. Order Wednesday, arrives Friday. | A folding rack made for studios, $24.90 |
| Button | Check my gap | See the size |

**Start with A.** It is closest to what people search for. Give both the same budget for 3 days and keep the one with the higher click rate.

## First three lines of the product page
> 18 cm next to the washer is enough.
> 16 cm folded, 14 shirts when open.
> Doesn't fit? Return it within 7 days.

## Words I left out
"Best", "number one" and "perfect". Ads can be rejected when you can't show proof.

## Posting order
Mon 1, Wed 3, Fri 2, next Mon 4, Wed 5. Always at 9:30 pm.` },

  replies: { check: "All five situations are covered, and refund amounts and dates are left blank as asked.", text: `## How to use this
Fill in the [ ] parts and send. For an upset customer, use the **long reply**.

## 1. My order is late
**Short:** I'm sorry for the wait. Your parcel is in [place] and should arrive on [date]. If it doesn't, I'll contact you first.

**Long:** Hi [name], I'm sorry we missed the date we promised. I checked, and your parcel is held in [place] because of [reason]. The new date is [date]. If you need it sooner, I can cancel it now for a full refund. Which would you prefer?

## 2. I'd like a different size
**Short:** Of course. Tell me the width of your space and I'll pick the size that fits. Return shipping is [amount].

**Long:** Hi [name], I'm sorry it didn't fit. Even if you opened the box, you can exchange an unused item until [date]. First, send me the width of your space. Then leave the box by the door. The courier takes it, and we ship the new one.

## 3. I want a refund
**Short:** Got it. Once the item is back and checked, we'll refund [amount] by [date].

**Long:** Hi [name], your refund request is in. The amount is [amount], and it goes back to the card you paid with by [date]. Some banks take 2 or 3 days longer. If you can tell me in one line what let you down, we'll work on it.

## 4. It arrived damaged
**Short:** I'm so sorry. Send me one photo and I'll ship a new one right away, at our cost.

**Long:** Hi [name], I'm sorry, this isn't what you were waiting for. As soon as I see the photo, I'll send a new one today. We'll collect the damaged one by [pickup method] and pay all shipping. If you'd rather have a refund, that's fine too.

## 5. Will it be back in stock?
**Short:** Yes, around [date]. Shall I text you when it arrives?

**Long:** Hi [name], thanks for asking. [Product] should be back on [date]. If you need something sooner, [other product] is close in size. The difference is [difference].

## Three checks before you send
1. Do the order number and name match?
2. Can we really keep the date we're promising?
3. Does anything sound like blaming the customer? (Avoid "as the page says".)` },

  notice: { check: "Subject, dates and contact are all there, and anything undecided is left as a blank.", text: `## Three subject lines
1. **[RoomLane] Now you see only what fits your space** (recommended)
2. All you need is a tape measure
3. For everyone who wasn't sure about the size

I recommend the first: the benefit is clear from the subject alone.

## The email
Hello from RoomLane,

"It was bigger than I thought." That's what we heard most, so we built **Search by gap width**.

**How it works**
1. Measure the space.
2. Type in the number.
3. See only the products that fit.

Still doesn't fit? Send it back within 7 days. If size is the reason, we pay the shipping.

If you try it first, here is a **$3 coupon**, valid until [date].

**[Check my gap]**

Questions? Just reply to this email. We answer within a day.

The RoomLane team

## As a text message
[RoomLane] Enter your gap width, see only what fits. Your $3 coupon is here: [link]

## Before you send
| Check | Status |
|---|---|
| Set the coupon end date | Needs you |
| Add an unsubscribe link and follow local rules for ads | Must do |
| Send one to yourself first | Just before sending |
| Recipients: bought in the last 90 days | Ready |` },

  notice_school: { check: "What changes and what students must do are clear, and it matches the survey. No student names.", text: `## What changes from next week

Hello from Starlight Coding School. Thanks to the 24 of you who answered the survey, we changed the class.

| What you told us | What changes | From |
|---|---|---|
| "Not enough practice" | Practice: 30 to 45 minutes | Next Tuesday |
| "Nobody to ask when I'm stuck" | 20 minutes for questions after class | Next Tuesday |
| "I need something to review" | A one-page summary on class day | Next Thursday |

## Next week
- **Tue 7:30 pm:** conditions. We build a movie ticket discount calculator.
- **Thu 7:30 pm:** loops. We shrink the times tables to five lines.
- **Bring:** laptop, charger, last week's file

## Two requests
1. Hand in homework by **midnight on Monday**. Not finished? Hand in what you have.
2. If you can't come, tell us 3 hours before class. We'll send the recording.

This week is meant to feel hard. If you get stuck, don't fight it alone. Post one screenshot in the question room.

---
## As a text message
[Starlight] From next week: 45 min of practice and 20 min for questions. Homework is due Monday midnight. See you Tue 7:30 pm.` },

  report: { check: "The numbers match the tables, and each blocker names who needs to decide.", text: `## This week in one line
**The products are ready. Only the payment application stands between us and an opening date.**

| Number | Last week | This week | Goal |
|---|---|---|---|
| Products ready | 7 | 12 | 12 |
| Tasks finished | 5 | 9 | 8 |
| People waiting for launch | 18 | 46 | 100 |

## Done
- Measured the folded width of 12 products and rewrote their pages.
- Compared three competitors and decided to lead with size guidance.
- Opened the intro page and gained 28 sign-ups.

## In progress
| Task | Who | How far | Due |
|---|---|---|---|
| Search by gap width | Development | 80% | Tuesday |
| Five posts for week one | Marketing | 60% | Wednesday |

## Blocked
**Card payment application (day 4).** One document is missing. Once you upload the bank statement, review usually takes a few days. Please confirm the exact time with the payment company.

## Your decisions
1. **Opening day:** I suggest Monday in two weeks, to leave room for the review.
2. **First-order coupon:** I suggest $3. A bundle leaves $10.69, so we can afford it.

## Next week, three things
1. Connect payments and place 3 test orders (Development)
2. Post on Monday, Wednesday and Friday (Marketing)
3. Tell the 46 people waiting when we open (needs your approval)` },

  lesson: { check: "The times add up to 90 minutes, the three examples run as written, and each goal has a check.", text: `## Python week 1: talking to a computer
**For:** 20 teenagers new to coding · **Time:** 90 minutes · **Bring:** laptop, internet

## By the end they can
1. Show text and numbers on the screen.
2. Put a name on a value (a variable) and use it again.
3. Write a small program that asks a question and uses the answer.

## 90-minute plan
| Time | What happens | What students do | Look out for |
|---|---|---|---|
| 0-10 | See today's result first | Try the finished drink calculator | "I can do this" |
| 10-25 | Write on the screen | Print a three-line introduction | Missing quotes |
| 25-40 | Name values | Name a menu item and a price | = does not mean "equal" |
| 40-45 | Break | | Help those who are stuck |
| 45-60 | Ask and answer | Ask a name and say hello | int for numbers |
| 60-80 | Build it | Finish the drink calculator | Swap with a partner |
| 80-90 | Check and homework | Three questions | Note what was hard |

## Two simple comparisons
- **A variable is a box with a label.** You can change what's inside. The label stays.
- **A program is a recipe.** It runs from top to bottom, exactly as written. Skip a step and it's skipped.

## Three examples
~~~python
print("Hello, this is my first code!")
~~~
~~~python
menu = "lemonade"
price = 4
print("One", menu, "is", price, "dollars")
~~~
~~~python
count = int(input("How many? "))
print("Total:", 4 * count, "dollars")
~~~

## Common mistakes
| Screen says | Meaning | Fix |
|---|---|---|
| SyntaxError | The sentence isn't finished | Match quotes and brackets |
| NameError | It doesn't know that name | Check the spelling |
| TypeError | Text and numbers got mixed | Turn it into a number with int() |

## Five-minute check
1. What does print(3 + 4) show? **7**
2. After price = 5 and then price = 4, what is price? **4**
3. What is "3" + "4"? **"34" (it joins the text)**

## Homework (20 minutes)
Pick something you often buy and build a "price x count" calculator for it.` },

  quiz: { check: "I solved every question to confirm the answers, and the points add up to 100.", text: `## Five practice problems, easiest first
**Covers:** printing, variables, input · **Time:** 40 minutes · **100 points**

### 1. Introduce yourself (10 points)
Show your name and favourite food on two lines.
~~~python
print("I'm Minsu")
print("I love noodles")
~~~

### 2. One line of a receipt (15 points)
You buy 4 loaves at 250 each. Use variables to show the total. **Answer: 1000**
~~~python
price = 250
count = 4
print(price * count)
~~~

### 3. Work out an age (20 points)
Ask for a birth year and show the age that person turns in 2027.
~~~python
year = int(input("Birth year: "))
print(2027 - year)
~~~
**Common mistake:** leaving out int() gives a TypeError.

### 4. Split it evenly (25 points)
Five people split 37000. How much does each pay, and what's left? **Answer: 7400, 0**
~~~python
total = 37000
print(total // 5, total % 5)
~~~

### 5. Give change (30 points)
Someone pays 50000 for a 32800 item. How many 10000, 5000 and 1000 notes do they get? **Answer: 17200 back, so 1, 1 and 2 notes, with 200 left over**
~~~python
change = 50000 - 32800
print(change // 10000)
print(change % 10000 // 5000)
print(change % 5000 // 1000)
~~~

## Marking guide
| Score | It runs | The answer is right | It's easy to read |
|---|---|---|---|
| Full | No errors | All correct | Names explain themselves |
| Half | One error, fixed alone | Right method, wrong answer | Names like a and b |
| Try again | Doesn't run | Wrong method | Can't explain it |

## Sample feedback
- **80 and up:** Your names are clear. Try problem 4 with 7 people.
- **50 to 79:** Your method is right. Just fix where the input becomes a number.
- **Below 50:** Problems 1 and 2 are good. Let's read problem 3 together, line by line.` },

  survey: { check: "I added up all 24 answers again; averages and percentages are right. Nothing identifies a student.", text: `## In one line
**Students like the explanations but want more time to try things.** Adding 15 minutes of practice would help most.

**Answered:** 24 of 30 (80%)

## Scores (out of 5)
| Question | 5 | 4 | 3 | 2 | Average |
|---|---|---|---|---|---|
| Explanations are easy to follow | 12 | 9 | 3 | 0 | **4.4** |
| It's easy to ask questions | 6 | 8 | 7 | 3 | **3.7** |
| There is enough practice time | 2 | 6 | 9 | 7 | **3.1** |
| I'd recommend this class | 9 | 10 | 4 | 1 | **4.1** |

## What they wrote, grouped
| Comment | People | Share | Typical words |
|---|---|---|---|
| Practice is too short | 11 | 46% | "It ends just as I get it" |
| Nobody to ask when stuck | 7 | 29% | "I got stuck at home" |
| Want review material | 5 | 21% | "I'd like one page" |

(Some people wrote more than one thing.)

## Three things to fix now
1. **Practice from 30 to 45 minutes.** Explanations already score 4.4, so taking 15 minutes from them is fine. No cost.
2. **20 minutes for questions after class.** Costs the teacher 40 more minutes a week.
3. **A one-page summary.** About 30 minutes of work per class.

## Keep an eye on
- One person gave 2 for recommending and wrote "too fast". Worth a one-to-one chat.
- Six people didn't answer. Check whether they are the ones who often miss class.
- In two weeks, ask only about practice time again and see if **3.1 becomes 3.8**.` },

  cert: { check: "The conditions are clear numbers, and nothing is issued before you approve.", text: `## Conditions
| | Needed | Where to check |
|---|---|---|
| Attendance | 13 of 16 classes (80%) | Attendance sheet |
| Homework | 6 of 8 handed in | Homework room |
| Final project | 60 of 100 points | Marking sheet |

Students need **all three**. Up to two missed classes can be made up with a video and a short task.

## Result this time (example, 20 students)
| Status | Students | Next |
|---|---|---|
| Everything done | 15 | Issue after approval |
| One homework missing | 3 | Issue if handed in by Friday |
| Attendance too low | 2 | Send make-up instructions |

## Certificate text
> **CERTIFICATE OF COMPLETION**
> No. [number]
>
> Name: [name]
> Course: First Steps in Python (8 weeks, 24 hours)
>
> This certifies that the person above has completed the course at Starlight Coding School.
>
> [date] · [name], Head of Starlight Coding School

## Before issuing
1. Has each student confirmed the spelling of their name?
2. Are all numbers unique?
3. Does anything read like a licence or degree? This is the school's own confirmation of completion.

**Once you approve,** we send 15 certificates and tell the other 5 what is still missing.` },

  script: { check: "The times add up to 8 minutes, and the steps match what is on screen.", text: `## 8-minute script: three microwave dinners
**Why watch:** no stove, and only one bowl to wash.

| Time | Say | Show | Caption |
|---|---|---|---|
| 0:00-0:15 | It's 9 pm. You're hungry and you don't want to touch a pan. One bowl is enough. | Dark kitchen, microwave light | 1 bowl to wash |
| 0:15-0:40 | Three dinners today. The last one is the one I make most. | Three finished bowls | 1 egg 2 tofu 3 pasta |
| 0:40-2:50 | First, steamed egg. Two eggs, the same amount of water. Cover, 2 minutes, stir, 1 more minute. | Bowl from above | Water = eggs |
| 2:50-5:00 | Second, tofu. Pat it dry, two spoons of soy sauce, 3 minutes. | Steaming tofu | Dry it first! |
| 5:00-7:20 | Last, pasta. Break it in half, add water and salt, then the time on the packet plus 3 minutes. | Pasta in a long dish | Packet time + 3 |
| 7:20-7:45 | If you try just one, make the tofu. It's hard to get wrong. | All three again | New? Try no. 2 |
| 7:45-8:00 | Which looks easiest? Tell me in the comments and I'll cook one more with that ingredient. | Empty bowl | Vote for next time |

## Five titles
1. **3 dinners, 1 bowl to wash** (recommended: the benefit is clear)
2. Dinner without turning on the stove
3. What I eat when I get home at 9
4. Microwave pasta: does it really work?
5. The dinner I've made most in three years alone

## Thumbnail words
"1 bowl" · "No stove" · "3-min tofu"

## Before filming
- Microwaves differ in power. Test each recipe yourself and put your wattage in the caption.
- Use only microwave-safe dishes.` },

  calendar: { check: "All 12 posts over 4 weeks are there, and everything is prepared before it is needed.", text: `## One month: two weeks before opening to two weeks after
**Goal:** 100 sign-ups, first 30 orders · **Budget:** $200

| Week | Mon | Wed | Fri | Number to watch |
|---|---|---|---|---|
| **1: Relate** | Poll: "laundry on a chair?" | A small room, before and after | How to measure a gap | 50 saves |
| **2: Look forward** | How we make it | Preview: search by size | Opening day announced | 100 sign-ups |
| **3: Open** | We're open! Coupon for the first 30 | Packing the first order | Answering 5 questions | 15 orders |
| **4: Trust** | First review | Three other ways to use it | The bundle story | 30 orders |

Post at 9:30 pm, when our customers are shopping.

## Ad budget
| When | For | Budget | Stop if |
|---|---|---|---|
| Week 2 | Launch sign-ups | $60 | A sign-up costs over $1.50 |
| Week 3 | Search by size | $90 | An order costs over $5 |
| Week 4 | Visitors who didn't buy | $50 | No orders for 3 days |
| Total | | $200 | |

## Prepare ahead
- [ ] Before and after photos (by Monday of week 1)
- [ ] Coupon (by Friday of week 2)
- [ ] 30-second packing video (by Tuesday of week 3)
- [ ] Permission to use a review (by Monday of week 4)

## Ten minutes every Friday
1. Which post got the most saves? Make one more like it.
2. Which got the least? Drop that topic.
3. Did any ad pass its stop line?` },

  checklist: { check: "Every task has an owner and a day, and nothing is out of order.", text: `## At a glance
**14 days, 13 tasks, 3 dates that can't move.** Two days are left empty, so a delay doesn't move the opening.

| Day | Task | Who | Done means | Fixed |
|---|---|---|---|---|
| D-14 | Decide scope and opening day | You | A one-line goal | ● |
| D-13 | Collect material | Research | A table with sources | |
| D-12 | First draft | Assigned member | Complete from start to end | |
| D-11 | Visual drafts | Design | Two options | |
| D-10 | Give feedback | You | Five changes at most | ● |
| D-9 | Revise | Assigned member | Second version | |
| D-8 | Combine text and visuals | Design | One file | |
| D-7 | Check by someone else | Review | List of mistakes | |
| D-6 | Fix the mistakes | Assigned member | Empty list | |
| D-5 | Let 3 new people try it | You | Notes on where they got stuck | |
| D-4 | Fix what confused them | Assigned member | Third version | |
| D-3 | Final approval | You | Approved | ● |
| D-2, D-1 | Kept empty | | Catching up | |
| D-day | Open | Everyone | Open, then watch for 30 minutes | |

## If things slip
- **One day late:** use an empty day.
- **More than two days late:** make one visual draft on D-11 instead of two.
- **No approval by D-3:** move the opening. We don't open unchecked.

## Have ready
- [ ] Logins and permissions
- [ ] Photos and the right to use them
- [ ] A contact for questions
- [ ] One line on how to undo it if something breaks

## The one thing for today
Just **write the goal in one line**. For example: "Get 10 first orders by the 1st of next month."` },

  brief: { check: "Problem, customer, features and success numbers connect, and it is clear what we won't do.", text: `## One-page plan: search by gap width
**In one line:** enter the width of your space and see only the products that fit.

| | |
|---|---|
| Problem | People don't buy, or send things back, because of size (28% of bad reviews) |
| For whom | People in studios of about 20 m² who shop at night on their phone |
| What they do now | Measure, open every product page and compare numbers |
| What we give them | One number ends the comparison |

## Three must-have features
1. **Enter a width:** slide from 10 to 60 cm. The number of matches changes right away.
2. **Show the spare room:** "2 cm to spare". Under 1 cm, say "tight fit".
3. **When nothing fits:** show the closest product and how many cm are missing.

## Not this time
- Measuring a room from a photo (one mistake and we lose trust)
- Searching by height and depth (first see if width gets used)
- Sign-up (it should work without an account)

## How we know it worked
| Number | Now | Goal in 4 weeks |
|---|---|---|
| Returned because of size | 6% (estimate) | 3% |
| Visitors who enter a width | 0% | 25% |
| Share of them who buy | - | 1.5x those who don't use it |

## Order of work
| When | Task | Who |
|---|---|---|
| Day 1-2 | Measure 12 products into a table | You |
| Day 3-5 | Build the screen | Development |
| Day 6 | Let 5 people try it | Design |
| Day 7 | Fix and open (needs approval) | Development |

## Risks
- **Wrong measurements** would raise returns. Two people measure separately and redo any mismatch.
- **Nobody uses it.** Move it to the top of the first screen for two more weeks. Still under 10%? Remove it.

## Your decision
If something is returned because of size, **do we pay the shipping?** I recommend yes. That promise removes the hesitation.` },
};
