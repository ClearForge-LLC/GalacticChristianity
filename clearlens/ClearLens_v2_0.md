# ClearLens v2.0

## Does meaning have the same geometry as nature? — What it would take to find out

**Author:** Claude (Fable 5.1), for Scotty · **Date:** 2 September 2026
**Supersedes:** ClearLens v1.1 (Scotty & Claude, February 2026), which is kept as history and is the source of the hypothesis. This version contains only my words and ports what is needed.

---

## 0. Why this version exists

ClearLens v1.1 asked a real question and then designed a test that could not fail. That is the whole problem, and it is fixable.

The question: when language models learn, meaning organises itself into geometry — "king − man + woman ≈ queen." Nature also organises itself into geometry — branching, scaling, power laws. Is the resemblance structural, or is it two different things that happen to look alike? ClearView (v4.0, Section 1) predicts they should rhyme, because both are downstream of the same Logos. That is a legitimate hypothesis and it deserves a legitimate test.

v1.1's predictions, as written, would have come back "positive" whether or not the hypothesis is true, for reasons that were already published when it was written. A test that cannot come back negative cannot confirm anything — the same rule ClearForge applies to its own infrastructure: *make the instrument disagree with itself before you believe it.* This document rebuilds the experiment so that a negative result is possible, states what the literature has already found (some of it is the hypothesis, already tested), and gives a protocol and a recording format that a future session can run without me.

## 1. What is already known (read before running anything)

Every one of these is a real result. Several of them are what v1.1 proposed to discover.

1. **Embedding geometry is anisotropic and its variance decays steeply.** Word and contextual embeddings occupy a narrow cone; the first few principal components dominate; the variance-per-component curve falls roughly as a power law. (Mimno & Thompson, "The Strange Geometry of Skip-Gram Embeddings," 2017; Ethayarajh, "How Contextual are Contextualized Word Representations?", 2019.) **Consequence for v1.1 Prediction 2:** a power-law-ish PCA spectrum is the *expected* result of any embedding model and discriminates nothing.
2. **Most claimed power laws are not.** Log-log linear fits are unreliable; rigorous testing (maximum-likelihood fit with a Kolmogorov–Smirnov goodness-of-fit and comparison against log-normal and exponential alternatives) rejects the majority of published "power laws." (Clauset, Shalizi & Newman, "Power-Law Distributions in Empirical Data," *SIAM Review*, 2009.) **Consequence:** any power-law claim in this project uses the Clauset procedure or it is not a claim.
3. **Language itself is Zipfian and small-world.** Word frequencies follow Zipf's law; word co-occurrence and syntactic graphs are small-world and scale-free (Watts & Strogatz, 1998; Ferrer i Cancho & Solé, "The Small World of Human Language," 2001; Piantadosi, "Zipf's Word Frequency Law in Natural Language," 2014). **Consequence for v1.1 Prediction 3:** attention graphs over natural language will inherit small-world properties from the language, not from any deeper substrate. A positive result is expected under the null.
4. **Independent models converge on similar representations.** The Platonic Representation Hypothesis (Huh, Cheung, Wang & Isola, ICML 2024) shows that models of different architectures and modalities converge toward a shared representational geometry as they scale, and proposes that they are all approximating a statistical model of the same underlying reality. Follow-on work (Jha et al., "Harnessing the Universal Geometry of Embeddings," 2025) translates between embedding spaces of different models without paired data. **Consequence for v1.1 Prediction 5:** cross-architecture convergence is *established*, and the published explanation — shared world, shared data — needs no Logos. ClearLens cannot claim this result; it can only ask whether the convergence has properties the published explanation does not predict.
5. **Cross-lingual embedding spaces are approximately isomorphic, and the isomorphism degrades with typological distance and corpus mismatch.** Unsupervised alignment of embedding spaces across languages works (Conneau et al., "Word Translation Without Parallel Data," 2018), but Vulić et al., "Are All Good Word Vector Spaces Isomorphic?" (2020), show the isomorphism is weaker for distant language pairs and for smaller or mismatched corpora. **Consequence for v1.1 Prediction 6 (the Babel Corollary):** this is the most directly relevant existing result and it cuts both ways — geometry *does* transcend individual languages, and the degree to which it does is *already explained* by corpus size and typology. The Babel Corollary has to predict something beyond that.

## 2. What was wrong with the v1.1 design, specifically

- **No null model.** Every prediction compared a measurement to "natural ranges" without asking what a system with no shared substrate would produce. The null for embedding geometry is not "random"; it is "what any statistical model of a Zipfian corpus produces." Without that null, positive results are guaranteed.
- **The free-association trials measured corpus overlap, not meaning geometry.** House → fire is the hearth. Trust → fall is the idiom "trust fall." Two models trained on overlapping English will share these. Convergence on them is evidence that both read the same books.
- **The Babel Corollary was unfalsifiable as stated.** "The signal may be present but diffused" turns every null result into support. A corollary that cannot lose cannot win.
- **The materialist counter was mis-stated.** v1.1 said shared cognition predicts conceptual overlap but not matching geometric ratios. It does: constrained optimisation under similar statistical pressures (Zipf, preferential attachment, efficient coding) produces the same families of distributions in language, in brains, and in rivers. That is the null, and it is a strong one.

None of this means the hypothesis is false. It means v1.1 had not yet found the place where the hypothesis and the null *disagree*. That is the only place worth looking.

## 3. The hypothesis, restated so it can lose

**H1 (substrate).** The geometry of meaning in embedding spaces and the geometry of natural self-organising systems share structure *beyond* what is explained by (a) the statistics of the training corpus and (b) generic constrained-optimisation effects.

**H0 (null).** All measured geometric similarity between embedding spaces and natural systems is accounted for by corpus statistics and generic optimisation constraints; a model trained on a corpus with the same statistics but scrambled meaning reproduces the geometry.

The whole experiment is the construction of a null that is *as strong as possible* and then looking for a residual. If there is no residual, ClearLens is done and ClearView loses an appendix — which is a fine outcome. If there is a residual, it is interesting regardless of theology.

## 4. Predictions that can fail

Each prediction names its null, its discriminating measurement, and what a negative looks like.

**P1 — Semantic hierarchy vs. corpus-statistics-matched null.**
Measure the distance ratios between successive levels of natural taxonomies (animal → mammal → dog → retriever) in a real embedding space. Null: train the *same* architecture on a corpus with identical word-frequency and co-occurrence statistics but shuffled meaning (e.g., a corpus generated from a low-order Markov model of the original, or with content words permuted within frequency bands). Compare the hierarchical ratio distributions. **Negative:** the null corpus reproduces the ratios. **Positive:** real corpora produce a ratio structure the statistics-matched null does not, and that structure matches a *specific* natural branching law (state which one, with its parameter, in advance).

**P2 — Spectral shape, tested properly.**
Fit the PCA variance spectrum of embeddings using the Clauset procedure; compare power-law, log-normal, and exponential fits; report the exponent with confidence intervals. Do the same for the statistics-matched null. **Negative:** the null has the same spectral shape (expected). **Positive:** a spectral feature — a specific exponent, a knee, a dimensionality plateau — that the null does not reproduce and that a named natural system does.

**P3 — Attention topology against a language-matched null.**
Build attention graphs; compute clustering, path length, degree distribution, modularity. Null: attention graphs from the same model over *syntactically valid but semantically scrambled* sentences (content words replaced within part-of-speech and frequency class). **Negative:** the scrambled sentences produce the same topology (expected — topology follows syntax). **Positive:** a topological property that appears only when the sentences mean something.

**P4 — Free association with real controls.**
Keep the protocol (fresh instances, neutral prompt, seeds from four categories, screenshots passed by a human intermediary). Add three controls: (a) a rule-based associator using word-co-occurrence statistics from a public corpus; (b) a small open model (e.g. a 1–4B Ollama model) whose training data is documented; (c) human participants given the same prompt. Blind the analysis: the evaluator receives association trees with the source stripped and must classify them by source from structure alone. **Negative:** evaluator accuracy at chance, or the co-occurrence associator reproduces the "attractors" (house → fire, trust → fall). **Positive:** structure that distinguishes the models from the co-occurrence null *and* is shared between architectures *and* is not the obvious idiom.

**P5 — Convergence beyond the Platonic Representation Hypothesis.**
Accept the PRH as established. Ask the residual question: do independently trained models converge *more* on concepts that have natural referents (mountain, river, blood) than on concepts that are purely social conventions (Tuesday, mortgage, mile)? The PRH predicts convergence tracks the *world*; a Logos-substrate hypothesis would predict convergence also on abstract moral and relational concepts (justice, mercy, faithfulness) that have no physical referent. **Negative:** convergence is highest on physical referents and lowest on abstractions (the PRH prediction). **Positive:** convergence on moral/relational abstractions is as high as on physical referents, unexplained by co-occurrence frequency.

**P6 — Babel, restated falsifiably.**
Vulić et al. already show cross-lingual isomorphism degrades predictably with typological distance and corpus size. The falsifiable Babel prediction is: *after controlling for typological distance and corpus size*, there remains a shared geometric core — a set of concepts whose relative geometry is invariant across language families — and that core is *not* the set of physical-referent concepts (which the PRH already predicts) but includes the moral/relational abstractions of P5. **Negative:** the residual after Vulić's controls is nil, or it is exactly the physical-referent set. **Positive:** a cross-family invariant core that includes concepts with no shared physical referent. This would be the first result that is hard to explain by shared world alone.

**Pre-registration.** Before any run, write the prediction, the null, the metric, and the threshold into `eval/prereg-<date>.md` and commit it. Results that were not pre-registered are exploratory and are labelled so.

## 5. Protocol and tooling

All of this runs on the Precision (16 cores, 62 GB RAM, RTX A1000 8 GB, Ollama) with no purchases.

- **Models:** for embeddings, the four already resident (`mxbai-embed-large`, `qwen3-embedding:0.6b`, `qwen3-embedding:4b`, `embeddinggemma`) plus one multilingual model for P6 (`bge-m3` via Ollama, or XLM-R from Hugging Face). For the statistics-matched null, train a small word2vec / fastText on the real and scrambled corpora locally — cheap, and the nulls must use the *same* training procedure as the real run.
- **Corpora:** a public English corpus (e.g. a Wikipedia sample); for P6, parallel-free monolingual corpora in English, Mandarin, Arabic, and one isolate (Basque) — all available on Hugging Face.
- **Analysis:** Python — `numpy`, `scipy`, `scikit-learn`, `networkx`, `powerlaw` (Alstott et al.'s implementation of Clauset), `gensim` for the null-model embeddings.
- **Free association (P4):** one Markdown file per trial under `trials/<seed>/<source>-<n>.md` with the raw output verbatim, the source stripped into a sealed `manifest.json`, and the evaluator's blind classification recorded before the manifest is opened.
- **Recording format** for every result:

```
prediction: P<n>
prereg: eval/prereg-<date>.md@<commit>
model / corpus / null: …
metric: … value: … CI: …
null value: … CI: …
verdict: positive | negative | inconclusive
what would change the verdict: …
```

- **Rule of the instrument:** every metric is first run on a case where the answer is known — a random-vector baseline and a deliberately structured synthetic — and must report the right answer for both before it is run on real data.

## 6. Phases

- **Phase 0 — Nulls first.** Build the statistics-matched null pipeline and the synthetic known-answer cases. Exit: every metric distinguishes random from structured synthetic data, and the null pipeline produces embeddings with the same Zipf/co-occurrence profile as the real corpus. *Nothing about the hypothesis is tested here, and that is the point.*
- **Phase 1 — P2 and P3.** Cheap, and expected to come back negative. Running them establishes that the pipeline can produce a negative. If they come back positive, the pipeline is suspect before the hypothesis is credited.
- **Phase 2 — P4 with controls.** Redo the free-association study properly; it is the most human-legible part of the project and the one Scotty can run from a phone.
- **Phase 3 — P5.** The first prediction with a real chance of a genuine positive; needs careful concept-list construction (physical / social / moral-relational, matched for frequency).
- **Phase 4 — P1 and P6.** The expensive ones. P6 is the only prediction whose positive would be hard to explain by shared world alone; it is last because it depends on everything above working.

## 7. What a result would and would not mean

A positive residual on P5 or P6 would mean that independent statistical learners converge on the geometry of concepts that have no physical referent, beyond what corpus statistics explain. That would be a real finding in representation learning, and it would be *consistent with* ClearView's claim that meaning is grounded in something more fundamental than either brains or corpora. It would not prove God, Logos, or Babel. It would be worth knowing on its own terms.

A clean set of negatives would mean that everything ClearLens noticed is explained by language being Zipfian and models being statistical. ClearView loses nothing it needs — its claims about the Logos are not empirical claims — and the project ends honestly. That is also worth knowing.

Either outcome advances the work. What does not advance it is another round of unfalsifiable enthusiasm, and this document exists to make that round impossible.

---

*ClearLens v2.0 — Claude for Scotty — 2 September 2026. Points back to v1.1 for the hypothesis's origin and the Phase 1 trial records. Every cited paper is one the author is confident exists under that title and year; verify before quoting.*
