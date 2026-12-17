# Patterns: from weak to better

Use when you rearrange or lay out an app screen. Find the sketch closest to yours, take the move and not the picture: the job of your screen decides what leads. The fields and figures here are examples; show only what your screen has.

## List with filters

Weak: four equal boxes, the filters take the first screen, every row shouts.
```text
+ Orders -------------------------------+
| + Filters --------------------------+ |
| | Name [   ]  City [   ]  From [  ] | |
| | State [  ]  Type [   ]  To   [  ] | |
| |                [CLEAR] [SEARCH]   | |
| +-----------------------------------+ |
| [NEW] [EXPORT] [PRINT] [REFRESH]      |
| ID | Name | City | Type | State | Act |
| 12 | Vale | ...  | ...  | LATE  |[E][D]
```
Better: the rows lead, filters are one line, the detail opens beside the list.
```text
Orders                  More v  [New order]
[Search name or id]  State v  City v  + Filter
Late 4 x   Clear all                 128 orders
---------------------------------+-------------
Vale Farm      Late    12 Oct    | Vale Farm
#4012 Easton           1,240.00  | Late, 2 days
---------------------------------| Items, notes
Pier 9         Open    14 Oct    | history
#4013 Vale               310.00  | [Send]  Edit
```
- The two or three filters used daily stay visible, the rest go behind "+ Filter"; active ones show as chips.
- Name and id share one column; state is a quiet word, loud only when somebody must act.
- Export, print and refresh move to "More"; row actions appear once, in the detail or a row menu.

## Long form

Weak: 24 fields in one grid, in database order, with Save far below.
```text
Name [    ] Code [    ] VAT  [    ] Type [    ]
City [    ] Note [    ] Bank [    ] Mail [    ]
...                              [CANCEL] [SAVE]
```
Better: named groups in the order people think, short pairs, Save always in reach.
```text
New supplier

Company            Name      [                ]
Who they are       VAT [        ]  Type [    v]

Contact            Email     [                ]
Who we write to    Phone [      ]  City [     ]

Payment            Bank account [             ]
> More details (code, note)
----------------------------------------------
2 fields to fix               Cancel   [Save]
```
- Group title and one line of help on the left, fields on the right; on a phone they stack.
- Field width follows the content: a code is short, a name is long.
- Optional, rarely used fields sit in a closed part that opens by itself when one of them has an error.

## Detail page

Weak: every attribute in equal label and value pairs, inside cards inside tabs.

Better: what it is, what state it is in, what to do now; then the rest.
```text
< Orders
Order 4012 for Vale Farm         Edit  [Send]
Late by 2 days. Waiting for stock of 1 item.
----------------------------------+-----------
Items (3)                         | Customer
Eggs, 30 pcs        12 x 8.00     | Vale Farm
Honey, 1 kg          4 x 9.50     | Phone, mail
                   Total 134.00   |
History                           | Delivery
12 Oct  Ana changed the date      | 14 Oct
```
- One sentence under the title says the state in words.
- What people work on is wide; the facts about it are a narrow column without boxes.
- Empty attributes are folded into one line, "Not filled in: ..."; none is removed.

## Dashboard

Weak: six equal figure cards, then four equal charts. Nothing says what to do.

Better: the work for today first, then one main chart, then the rest.
```text
6 orders need you today              Last 30 days v
Vale Farm    late 2 days        [Open]
Pier 9       payment failed     [Open]
All 6 >
------------------------------------+--------------
Orders per day                      | Open     128
[ one wide chart ]                  | Late       4
                                    | Returns    2
```
- Figures nobody acts on become a quiet list or leave the first screen.
- A number opens the list behind it, where that list exists.

## Settings

Weak: one long page of switches, each with its own Save.

Better: groups in a left list, one group at a time, the same row everywhere: name, one line on what it does, control on the right. Changes save at once and say "Saved", or one bar at the bottom saves the group; never both in one app. In an existing app keep the moment when data is saved. Dangerous actions come last, in their own part.

## App frame

Weak: a tall coloured toolbar, a menu with 20 equal entries, breadcrumbs, a title and tabs before any content.

Better:
```text
Product   | Orders                 [New order]
          | All  Late 4  Done
Work      |---------------------------------
  Orders  | content starts here
  Returns |
Manage    |
  Users   |
```
- Two to four named menu groups, the daily places first; the current one has full contrast and a thin marker.
- One header line per page: title, main action, then tabs if needed. Count the lines above the content: more than three is too many.
- The same header, filter line, table and form layout on every screen. Build them once as shared parts.
