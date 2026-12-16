import * as Command from "effect/ui/Command";
import { SubmitBallot, UnvoteEntry, VoteEntry } from "@/api/ballots.ts";
import { roundState } from "@/lib/rounds.ts";
import { isSinglePick, stepScore } from "../BallotView.logic.ts";
import {
  BallotViewDef,
  BallotViewMessage,
  getActiveEntry,
  getSavedSet,
  WriteSavedIdsCommand,
} from "./BallotView.def.ts";

export const handleVote = BallotViewDef.update("Vote", ($, { entryId, body }) =>
  $.evolve({ mutationError: null }).run(
    VoteEntry.make({
      caller: $.props.caller,
      id: $.props.detail.ballot.id,
      vote: { entryId, ...body },
    }).pipe(
      Command.match({
        onSuccess: () => BallotViewMessage.MutationSucceeded(),
        onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
      }),
    ),
  ),
);

export const handleUnvote = BallotViewDef.update("Unvote", ($, { entryId }) =>
  $.evolve({ mutationError: null }).run(
    UnvoteEntry.make({
      caller: $.props.caller,
      id: $.props.detail.ballot.id,
      entryId,
    }).pipe(
      Command.match({
        onSuccess: () => BallotViewMessage.MutationSucceeded(),
        onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
      }),
    ),
  ),
);

export const handleToggleSaved = BallotViewDef.update("ToggleSaved", ($, { entryId }) => {
  const current = getSavedSet($.props.detail, $.model);

  if (current.has(entryId)) {
    current.delete(entryId);
  } else {
    current.add(entryId);
  }

  const ids = [...current];

  return $.evolve({ savedOverrides: ids }).run(WriteSavedIdsCommand.make({ ballotId: $.props.detail.ballot.id, ids }));
});

export const handleSaveKeyPressed = BallotViewDef.update("SaveKeyPressed", ($) => {
  const { ballot } = $.props.detail;

  if (roundState(ballot, new Date($.reads.now)) !== "Open" || ballot.submitted_at !== null) {
    return $.model;
  }

  const activeEntry = getActiveEntry($.props.detail, $.model);

  if (!activeEntry) {
    return $.model;
  }

  const current = getSavedSet($.props.detail, $.model);

  if (current.has(activeEntry.id)) {
    current.delete(activeEntry.id);
  } else {
    current.add(activeEntry.id);
  }

  const ids = [...current];

  return $.evolve({ savedOverrides: ids }).run(WriteSavedIdsCommand.make({ ballotId: ballot.id, ids }));
});

export const handleScoreKeyPressed = BallotViewDef.update("ScoreKeyPressed", ($, { score }) => {
  const { ballot } = $.props.detail;

  if (roundState(ballot, new Date($.reads.now)) !== "Open" || ballot.submitted_at !== null) {
    return $.model;
  }

  const activeEntry = getActiveEntry($.props.detail, $.model);

  if (!activeEntry || ballot.rules.method !== "rating") {
    return $.model;
  }

  const currentValue = $.props.detail.votes.find((v) => v.entry_id === activeEntry.id)?.value ?? null;

  if (score === null || score === currentValue) {
    return $.evolve({ mutationError: null }).run(
      UnvoteEntry.make({
        caller: $.props.caller,
        id: ballot.id,
        entryId: activeEntry.id,
      }).pipe(
        Command.match({
          onSuccess: () => BallotViewMessage.MutationSucceeded(),
          onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
        }),
      ),
    );
  }

  return $.evolve({ mutationError: null }).run(
    VoteEntry.make({
      caller: $.props.caller,
      id: ballot.id,
      vote: { entryId: activeEntry.id, value: score },
    }).pipe(
      Command.match({
        onSuccess: () => BallotViewMessage.MutationSucceeded(),
        onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
      }),
    ),
  );
});

export const handleStepScoreKey = BallotViewDef.update("StepScoreKey", ($, { delta }) => {
  const { ballot } = $.props.detail;

  if (roundState(ballot, new Date($.reads.now)) !== "Open" || ballot.submitted_at !== null) {
    return $.model;
  }

  const activeEntry = getActiveEntry($.props.detail, $.model);
  const { rules } = ballot;

  if (!activeEntry || rules.method !== "rating") {
    return $.model;
  }

  const currentValue = $.props.detail.votes.find((v) => v.entry_id === activeEntry.id)?.value ?? null;
  const next = stepScore(currentValue, delta, rules.scale);

  if (next === null) {
    return $.evolve({ mutationError: null }).run(
      UnvoteEntry.make({
        caller: $.props.caller,
        id: ballot.id,
        entryId: activeEntry.id,
      }).pipe(
        Command.match({
          onSuccess: () => BallotViewMessage.MutationSucceeded(),
          onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
        }),
      ),
    );
  }

  return $.evolve({ mutationError: null }).run(
    VoteEntry.make({
      caller: $.props.caller,
      id: ballot.id,
      vote: { entryId: activeEntry.id, value: next },
    }).pipe(
      Command.match({
        onSuccess: () => BallotViewMessage.MutationSucceeded(),
        onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
      }),
    ),
  );
});

export const handlePickKeyPressed = BallotViewDef.update("PickKeyPressed", ($) => {
  const { ballot } = $.props.detail;

  if (roundState(ballot, new Date($.reads.now)) !== "Open" || ballot.submitted_at !== null) {
    return $.model;
  }

  const activeEntry = getActiveEntry($.props.detail, $.model);
  const { rules } = ballot;

  if (!activeEntry || rules.method !== "pick") {
    return $.model;
  }

  if (isSinglePick(rules)) {
    const current = getSavedSet($.props.detail, $.model);

    if (current.has(activeEntry.id)) {
      current.delete(activeEntry.id);
    } else {
      current.add(activeEntry.id);
    }

    const ids = [...current];

    return $.evolve({ savedOverrides: ids }).run(WriteSavedIdsCommand.make({ ballotId: ballot.id, ids }));
  }

  const voted = $.props.detail.votes.some((v) => v.entry_id === activeEntry.id);

  if (voted) {
    return $.evolve({ mutationError: null }).run(
      UnvoteEntry.make({
        caller: $.props.caller,
        id: ballot.id,
        entryId: activeEntry.id,
      }).pipe(
        Command.match({
          onSuccess: () => BallotViewMessage.MutationSucceeded(),
          onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
        }),
      ),
    );
  }

  if ($.props.detail.votes.length < rules.max_votes) {
    return $.evolve({ mutationError: null }).run(
      VoteEntry.make({
        caller: $.props.caller,
        id: ballot.id,
        vote: { entryId: activeEntry.id },
      }).pipe(
        Command.match({
          onSuccess: () => BallotViewMessage.MutationSucceeded(),
          onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
        }),
      ),
    );
  }

  return $.model;
});

export const handleFavoriteKeyPressed = BallotViewDef.update("FavoriteKeyPressed", ($) => {
  const { ballot } = $.props.detail;

  if (roundState(ballot, new Date($.reads.now)) !== "Open" || ballot.submitted_at !== null) {
    return $.model;
  }

  const activeEntry = getActiveEntry($.props.detail, $.model);
  const { rules } = ballot;

  if (!activeEntry || !rules.favorite) {
    return $.model;
  }

  const existing = $.props.detail.votes.find((v) => v.entry_id === activeEntry.id);

  if (rules.method === "rating") {
    if (!existing) {
      return $.model;
    }
  } else if (!existing && $.props.detail.votes.length >= rules.max_votes) {
    return $.model;
  }

  return $.evolve({ mutationError: null }).run(
    VoteEntry.make({
      caller: $.props.caller,
      id: ballot.id,
      vote: { entryId: activeEntry.id, favorite: !(existing?.favorite ?? false) },
    }).pipe(
      Command.match({
        onSuccess: () => BallotViewMessage.MutationSucceeded(),
        onFailure: (error) => BallotViewMessage.MutationFailed({ error }),
      }),
    ),
  );
});

export const handleConfirmedSubmit = BallotViewDef.update("ConfirmedSubmit", ($) => {
  const { ballot, votes } = $.props.detail;
  const single = isSinglePick(ballot.rules);
  const activeEntry = getActiveEntry($.props.detail, $.model);

  if (single && activeEntry) {
    const alreadyVoted = votes.some((v) => v.entry_id === activeEntry.id);
    const other = votes.find((item) => item.entry_id !== activeEntry.id);

    if (other) {
      return $.evolve({ submitError: null, submittingSingle: true }).run(
        UnvoteEntry.make({
          caller: $.props.caller,
          id: ballot.id,
          entryId: other.entry_id,
        }).pipe(
          Command.match({
            onSuccess: () =>
              BallotViewMessage.SinglePickUnvoted({
                targetEntryId: activeEntry.id,
                alreadyVoted,
              }),
            onFailure: (error) => BallotViewMessage.SubmitFailed({ error }),
          }),
        ),
      );
    }

    if (!alreadyVoted) {
      return $.evolve({ submitError: null, submittingSingle: true }).run(
        VoteEntry.make({
          caller: $.props.caller,
          id: ballot.id,
          vote: { entryId: activeEntry.id },
        }).pipe(
          Command.match({
            onSuccess: () => BallotViewMessage.SinglePickVoted(),
            onFailure: (error) => BallotViewMessage.SubmitFailed({ error }),
          }),
        ),
      );
    }
  }

  return $.evolve({ submitError: null, submittingSingle: true }).run(
    SubmitBallot.make({ caller: $.props.caller, id: ballot.id }).pipe(
      Command.match({
        onSuccess: () => BallotViewMessage.SubmitSucceeded(),
        onFailure: (error) => BallotViewMessage.SubmitFailed({ error }),
      }),
    ),
  );
});

export const handleSinglePickUnvoted = BallotViewDef.update(
  "SinglePickUnvoted",
  ($, { targetEntryId, alreadyVoted }) => {
    const ballotId = $.props.detail.ballot.id;

    if (!alreadyVoted) {
      return $.run(
        VoteEntry.make({
          caller: $.props.caller,
          id: ballotId,
          vote: { entryId: targetEntryId },
        }).pipe(
          Command.match({
            onSuccess: () => BallotViewMessage.SinglePickVoted(),
            onFailure: (error) => BallotViewMessage.SubmitFailed({ error }),
          }),
        ),
      );
    }

    return $.run(
      SubmitBallot.make({ caller: $.props.caller, id: ballotId }).pipe(
        Command.match({
          onSuccess: () => BallotViewMessage.SubmitSucceeded(),
          onFailure: (error) => BallotViewMessage.SubmitFailed({ error }),
        }),
      ),
    );
  },
);

export const handleSinglePickVoted = BallotViewDef.update("SinglePickVoted", ($) =>
  $.run(
    SubmitBallot.make({ caller: $.props.caller, id: $.props.detail.ballot.id }).pipe(
      Command.match({
        onSuccess: () => BallotViewMessage.SubmitSucceeded(),
        onFailure: (error) => BallotViewMessage.SubmitFailed({ error }),
      }),
    ),
  ),
);
