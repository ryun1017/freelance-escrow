
import { expect } from "chai";
import hre from "hardhat";

const { ethers } = await hre.network.create();

describe("FreelanceEscrow - SC-01", function () {

  it("Should create and fund an Agreement", async function () {
    const [client, freelancer, arbiter] =
      await ethers.getSigners();

    const escrow =
      await ethers.deployContract("FreelanceEscrow");

    const amount1 = ethers.parseEther("0.5");
    const amount2 = ethers.parseEther("1.0");
    const total = amount1 + amount2;

    await expect(
      escrow.connect(client).createAgreement(
        "Website Development",
        freelancer.address,
        arbiter.address,
        ["UI Design", "Frontend Implementation"],
        [amount1, amount2],
        { value: total }
      )
    ).to.emit(escrow, "EscrowCreated")
      .withArgs(
        1n,
        client.address,
        freelancer.address,
        arbiter.address,
        total
      );

    expect(await escrow.agreementCount()).to.equal(1n);

    const agreement = await escrow.agreements(1n);

    expect(agreement.client).to.equal(client.address);
    expect(agreement.totalDeposited).to.equal(total);
    expect(agreement.state).to.equal(0n);

    const balance = await ethers.provider.getBalance(
      await escrow.getAddress()
    );

    expect(balance).to.equal(total);
  });

  it("Should reject incorrect ETH deposit", async function () {
    const [client, freelancer, arbiter] =
      await ethers.getSigners();

    const escrow =
      await ethers.deployContract("FreelanceEscrow");

    const required = ethers.parseEther("1.0");
    const sent = ethers.parseEther("0.5");

    await expect(
      escrow.connect(client).createAgreement(
        "Test Project",
        freelancer.address,
        arbiter.address,
        ["Milestone 1"],
        [required],
        { value: sent }
      )
    ).to.be.revertedWithCustomError(
      escrow,
      "DepositMismatch"
    );

    expect(await escrow.agreementCount()).to.equal(0n);
  });

});


describe("FreelanceEscrow - SC-02", function () {

  async function deployAgreement() {
    const [client, freelancer, arbiter, outsider] =
      await ethers.getSigners();

    const escrow =
      await ethers.deployContract("FreelanceEscrow");

    const tx = await escrow.connect(client).createAgreement(
      "Website Project",
      freelancer.address,
      arbiter.address,
      ["UI Design", "Implementation"],
      [
        ethers.parseEther("0.5"),
        ethers.parseEther("1.0")
      ],
      { value: ethers.parseEther("1.5") }
    );

    await tx.wait();

    return { escrow, client, freelancer, arbiter, outsider };
  }

  it("Should allow Freelancer to submit and resubmit CID", async function () {
    const { escrow, freelancer } = await deployAgreement();

    const cid1 = "test-cid-version-1";
    const cid2 = "test-cid-version-2";

    await expect(
      escrow.connect(freelancer)
        .submitMilestoneEvidence(1n, 0n, cid1)
    ).to.emit(escrow, "MilestoneSubmitted")
      .withArgs(1n, 0n, cid1);

    await expect(
      escrow.connect(freelancer)
        .submitMilestoneEvidence(1n, 0n, cid2)
    ).to.emit(escrow, "MilestoneSubmitted")
      .withArgs(1n, 0n, cid2);
  });

  it("Should reject unauthorized submission", async function () {
    const { escrow, client, outsider } = await deployAgreement();

    await expect(
      escrow.connect(client)
        .submitMilestoneEvidence(1n, 0n, "test-cid")
    ).to.be.revertedWithCustomError(
      escrow, "NotFreelancer"
    ).withArgs(client.address);

    await expect(
      escrow.connect(outsider)
        .submitMilestoneEvidence(1n, 0n, "test-cid")
    ).to.be.revertedWithCustomError(
      escrow, "NotFreelancer"
    ).withArgs(outsider.address);
  });

  it("Should reject empty or oversized CID", async function () {
    const { escrow, freelancer } = await deployAgreement();

    await expect(
      escrow.connect(freelancer)
        .submitMilestoneEvidence(1n, 0n, "")
    ).to.be.revertedWithCustomError(
      escrow, "EmptyText"
    );

    await expect(
      escrow.connect(freelancer)
        .submitMilestoneEvidence(1n, 0n, "x".repeat(129))
    ).to.be.revertedWithCustomError(
      escrow, "TextTooLong"
    );
  });

  it("Should reject invalid Agreement or Milestone IDs", async function () {
    const { escrow, freelancer } = await deployAgreement();

    await expect(
      escrow.connect(freelancer)
        .submitMilestoneEvidence(999n, 0n, "test-cid")
    ).to.be.revertedWithCustomError(
      escrow, "AgreementNotFound"
    ).withArgs(999n);

    await expect(
      escrow.connect(freelancer)
        .submitMilestoneEvidence(1n, 999n, "test-cid")
    ).to.be.revertedWithCustomError(
      escrow, "MilestoneNotFound"
    ).withArgs(1n, 999n);
  });

});



describe("FreelanceEscrow - SC-03", function () {
  async function deployAgreement() {
    const [client, freelancer, arbiter, outsider] =
      await ethers.getSigners();

    const escrow =
      await ethers.deployContract("FreelanceEscrow");

    const amount1 = ethers.parseEther("0.5");
    const amount2 = ethers.parseEther("1.0");

    await (
      await escrow.connect(client).createAgreement(
        "Website Project",
        freelancer.address,
        arbiter.address,
        ["UI Design", "Implementation"],
        [amount1, amount2],
        { value: amount1 + amount2 }
      )
    ).wait();

    return {
      escrow, client, freelancer, arbiter,
      outsider, amount1, amount2
    };
  }

  it("Should approve and transfer exact ETH", async function () {
    const {
      escrow, client, freelancer, amount1, amount2
    } = await deployAgreement();

    await (
      await escrow.connect(freelancer)
        .submitMilestoneEvidence(1n, 0n, "cid-1")
    ).wait();

    const before = await ethers.provider.getBalance(
      freelancer.address
    );

    await expect(
      escrow.connect(client).approveMilestone(1n, 0n)
    ).to.emit(escrow, "PaymentReleased")
      .withArgs(1n, 0n, freelancer.address, amount1);

    const after = await ethers.provider.getBalance(
      freelancer.address
    );

    expect(after - before).to.equal(amount1);

    const agreement = await escrow.agreements(1n);

    expect(agreement.totalReleased).to.equal(amount1);
    expect(agreement.state).to.equal(0n);

    const balance = await ethers.provider.getBalance(
      await escrow.getAddress()
    );

    expect(balance).to.equal(amount2);
  });

  it("Should complete Agreement when all milestones are paid", async function () {
    const {
      escrow, client, freelancer, amount1, amount2
    } = await deployAgreement();

    await (
      await escrow.connect(freelancer)
        .submitMilestoneEvidence(1n, 0n, "cid-1")
    ).wait();

    await (
      await escrow.connect(freelancer)
        .submitMilestoneEvidence(1n, 1n, "cid-2")
    ).wait();

    await (
      await escrow.connect(client)
        .approveMilestone(1n, 0n)
    ).wait();

    await (
      await escrow.connect(client)
        .approveMilestone(1n, 1n)
    ).wait();

    const agreement = await escrow.agreements(1n);

    expect(agreement.state).to.equal(2n);
    expect(agreement.totalReleased).to.equal(
      amount1 + amount2
    );

    expect(
      await ethers.provider.getBalance(
        await escrow.getAddress()
      )
    ).to.equal(0n);
  });

  it("Should reject unauthorized approval", async function () {
    const { escrow, freelancer, outsider } =
      await deployAgreement();

    await (
      await escrow.connect(freelancer)
        .submitMilestoneEvidence(1n, 0n, "cid")
    ).wait();

    await expect(
      escrow.connect(outsider).approveMilestone(1n, 0n)
    ).to.be.revertedWithCustomError(
      escrow, "NotClient"
    ).withArgs(outsider.address);

    await expect(
      escrow.connect(freelancer).approveMilestone(1n, 0n)
    ).to.be.revertedWithCustomError(
      escrow, "NotClient"
    ).withArgs(freelancer.address);
  });

  it("Should reject approval before submission and double payment", async function () {
    const { escrow, client, freelancer } =
      await deployAgreement();

    await expect(
      escrow.connect(client).approveMilestone(1n, 0n)
    ).to.be.revertedWithCustomError(
      escrow, "InvalidMilestoneState"
    );

    await (
      await escrow.connect(freelancer)
        .submitMilestoneEvidence(1n, 0n, "cid")
    ).wait();

    await (
      await escrow.connect(client)
        .approveMilestone(1n, 0n)
    ).wait();

    await expect(
      escrow.connect(client).approveMilestone(1n, 0n)
    ).to.be.revertedWithCustomError(
      escrow, "InvalidMilestoneState"
    );
  });

  it("Should reject invalid Agreement and Milestone IDs", async function () {
    const { escrow, client } = await deployAgreement();

    await expect(
      escrow.connect(client).approveMilestone(0n, 0n)
    ).to.be.revertedWithCustomError(
      escrow, "AgreementNotFound"
    ).withArgs(0n);

    await expect(
      escrow.connect(client).approveMilestone(1n, 99n)
    ).to.be.revertedWithCustomError(
      escrow, "MilestoneNotFound"
    ).withArgs(1n, 99n);
  });
});


describe("FreelanceEscrow - SC-04/SC-05", function () {
  async function deployAgreement() {
    const [client, freelancer, arbiter, outsider] =
      await ethers.getSigners();

    const escrow = await ethers.deployContract(
      "FreelanceEscrow"
    );

    const amount1 = ethers.parseEther("0.5");
    const amount2 = ethers.parseEther("1.0");

    await (
      await escrow.connect(client).createAgreement(
        "Dispute Test Project",
        freelancer.address,
        arbiter.address,
        ["Milestone 1", "Milestone 2"],
        [amount1, amount2],
        { value: amount1 + amount2 }
      )
    ).wait();

    return {
      escrow, client, freelancer, arbiter,
      outsider, amount1, amount2
    };
  }

  async function submit(
    escrow: any,
    freelancer: any,
    milestoneId: bigint
  ) {
    await (
      await escrow.connect(freelancer)
        .submitMilestoneEvidence(
          1n, milestoneId, "test-cid"
        )
    ).wait();
  }

  it("Should allow Client to raise a dispute", async function () {
    const { escrow, client, freelancer } =
      await deployAgreement();

    await submit(escrow, freelancer, 0n);

    await expect(
      escrow.connect(client).raiseDispute(
        1n, 0n, "Work does not meet requirements"
      )
    ).to.emit(escrow, "DisputeRaised")
      .withArgs(
        1n, 0n, client.address,
        "Work does not meet requirements"
      );

    const agreement = await escrow.agreements(1n);

    expect(agreement.state).to.equal(1n);
    expect(agreement.activeDisputeCount).to.equal(1n);
  });

  it("Should allow Freelancer but reject outsider", async function () {
    const { escrow, freelancer, outsider } =
      await deployAgreement();

    await submit(escrow, freelancer, 0n);

    await expect(
      escrow.connect(outsider).raiseDispute(
        1n, 0n, "Unauthorized"
      )
    ).to.be.revertedWithCustomError(
      escrow, "NotParticipant"
    ).withArgs(outsider.address);

    await (
      await escrow.connect(freelancer).raiseDispute(
        1n, 0n, "Payment disagreement"
      )
    ).wait();

    expect(
      (await escrow.agreements(1n)).activeDisputeCount
    ).to.equal(1n);
  });

  it("Should reject invalid disputes", async function () {
    const { escrow, client, freelancer } =
      await deployAgreement();

    await expect(
      escrow.connect(client).raiseDispute(
        1n, 0n, "Not submitted"
      )
    ).to.be.revertedWithCustomError(
      escrow, "InvalidMilestoneState"
    );

    await submit(escrow, freelancer, 0n);

    await expect(
      escrow.connect(client).raiseDispute(1n, 0n, "")
    ).to.be.revertedWithCustomError(
      escrow, "EmptyText"
    );

    await expect(
      escrow.connect(client).raiseDispute(
        1n, 0n, "x".repeat(501)
      )
    ).to.be.revertedWithCustomError(
      escrow, "TextTooLong"
    );

    await expect(
      escrow.connect(client).raiseDispute(
        0n, 0n, "Invalid agreement"
      )
    ).to.be.revertedWithCustomError(
      escrow, "AgreementNotFound"
    );

    await expect(
      escrow.connect(client).raiseDispute(
        1n, 99n, "Invalid milestone"
      )
    ).to.be.revertedWithCustomError(
      escrow, "MilestoneNotFound"
    );
  });

  it("Should allow other milestones during dispute", async function () {
    const { escrow, client, freelancer, amount2 } =
      await deployAgreement();

    await submit(escrow, freelancer, 0n);

    await (
      await escrow.connect(client).raiseDispute(
        1n, 0n, "Disputed work"
      )
    ).wait();

    // Other milestone can still be submitted and paid
    await submit(escrow, freelancer, 1n);

    await (
      await escrow.connect(client)
        .approveMilestone(1n, 1n)
    ).wait();

    const agreement = await escrow.agreements(1n);

    expect(agreement.totalReleased).to.equal(amount2);
    expect(agreement.activeDisputeCount).to.equal(1n);
    expect(agreement.state).to.equal(1n);
  });

  it("Should resolve dispute in favor of Freelancer", async function () {
    const {
      escrow, client, freelancer, arbiter,
      amount1, amount2
    } = await deployAgreement();

    await submit(escrow, freelancer, 0n);
    await submit(escrow, freelancer, 1n);

    await (
      await escrow.connect(client)
        .approveMilestone(1n, 1n)
    ).wait();

    await (
      await escrow.connect(client).raiseDispute(
        1n, 0n, "Review required"
      )
    ).wait();

    const before = await ethers.provider.getBalance(
      freelancer.address
    );

    await expect(
      escrow.connect(arbiter)
        .resolveDispute(1n, 0n, true)
    ).to.emit(escrow, "DisputeResolved")
      .withArgs(
        1n, 0n, freelancer.address, amount1
      );

    const after = await ethers.provider.getBalance(
      freelancer.address
    );

    expect(after - before).to.equal(amount1);

    const agreement = await escrow.agreements(1n);

    expect(agreement.totalReleased).to.equal(
      amount1 + amount2
    );
    expect(agreement.activeDisputeCount).to.equal(0n);
    expect(agreement.state).to.equal(2n);
  });

  it("Should resolve dispute in favor of Client", async function () {
    const {
      escrow, client, freelancer, arbiter, amount1
    } = await deployAgreement();

    await submit(escrow, freelancer, 0n);

    await (
      await escrow.connect(client).raiseDispute(
        1n, 0n, "Unsatisfactory delivery"
      )
    ).wait();

    const before = await ethers.provider.getBalance(
      client.address
    );

    await (
      await escrow.connect(arbiter)
        .resolveDispute(1n, 0n, false)
    ).wait();

    const after = await ethers.provider.getBalance(
      client.address
    );

    expect(after - before).to.equal(amount1);

    const agreement = await escrow.agreements(1n);

    expect(agreement.totalRefunded).to.equal(amount1);
    expect(agreement.activeDisputeCount).to.equal(0n);
    expect(agreement.state).to.equal(0n);
  });

  it("Should handle multiple disputes and block repeat resolution", async function () {
    const {
      escrow, client, freelancer, arbiter,
      outsider, amount1, amount2
    } = await deployAgreement();

    await submit(escrow, freelancer, 0n);
    await submit(escrow, freelancer, 1n);

    await (
      await escrow.connect(client).raiseDispute(
        1n, 0n, "Reason 1"
      )
    ).wait();

    await (
      await escrow.connect(freelancer).raiseDispute(
        1n, 1n, "Reason 2"
      )
    ).wait();

    expect(
      (await escrow.agreements(1n)).activeDisputeCount
    ).to.equal(2n);

    await expect(
      escrow.connect(outsider)
        .resolveDispute(1n, 0n, true)
    ).to.be.revertedWithCustomError(
      escrow, "NotArbiter"
    );

    await (
      await escrow.connect(arbiter)
        .resolveDispute(1n, 0n, true)
    ).wait();

    let agreement = await escrow.agreements(1n);

    expect(agreement.activeDisputeCount).to.equal(1n);
    expect(agreement.state).to.equal(1n);

    await expect(
      escrow.connect(arbiter)
        .resolveDispute(1n, 0n, true)
    ).to.be.revertedWithCustomError(
      escrow, "InvalidMilestoneState"
    );

    await (
      await escrow.connect(arbiter)
        .resolveDispute(1n, 1n, false)
    ).wait();

    agreement = await escrow.agreements(1n);

    expect(agreement.activeDisputeCount).to.equal(0n);
    expect(agreement.totalReleased).to.equal(amount1);
    expect(agreement.totalRefunded).to.equal(amount2);
    expect(agreement.state).to.equal(2n);
  });
});


describe("FreelanceEscrow - SC-06", function () {
  async function deployAgreement() {
    const [client, freelancer, arbiter, outsider] =
      await ethers.getSigners();

    const escrow = await ethers.deployContract(
      "FreelanceEscrow"
    );

    const amount1 = ethers.parseEther("0.5");
    const amount2 = ethers.parseEther("1.0");
    const total = amount1 + amount2;

    await (
      await escrow.connect(client).createAgreement(
        "Cancellation Test Project",
        freelancer.address,
        arbiter.address,
        ["Milestone 1", "Milestone 2"],
        [amount1, amount2],
        { value: total }
      )
    ).wait();

    return {
      escrow, client, freelancer, arbiter,
      outsider, amount1, amount2, total
    };
  }

  it("Should cancel and refund full deposit", async function () {
    const { escrow, client, total } =
      await deployAgreement();

    const before = await ethers.provider.getBalance(
      client.address
    );

    const tx = await escrow.connect(client)
      .cancelAndRefund(1n);

    await expect(tx)
      .to.emit(escrow, "RefundClaimed")
      .withArgs(1n, client.address, total);

    const receipt = await tx.wait();

    const gasCost =
      receipt!.gasUsed * receipt!.gasPrice;

    const after = await ethers.provider.getBalance(
      client.address
    );

    expect(after + gasCost - before).to.equal(total);

    const agreement = await escrow.agreements(1n);

    expect(agreement.state).to.equal(3n);
    expect(agreement.totalRefunded).to.equal(total);
    expect(agreement.totalReleased).to.equal(0n);

    expect(
      await ethers.provider.getBalance(
        await escrow.getAddress()
      )
    ).to.equal(0n);
  });

  it("Should reject cancellation by non-Client", async function () {
    const { escrow, freelancer, outsider } =
      await deployAgreement();

    for (const actor of [freelancer, outsider]) {
      await expect(
        escrow.connect(actor).cancelAndRefund(1n)
      ).to.be.revertedWithCustomError(
        escrow, "NotClient"
      ).withArgs(actor.address);
    }
  });

  it("Should reject cancellation after submission", async function () {
    const { escrow, client, freelancer } =
      await deployAgreement();

    await (
      await escrow.connect(freelancer)
        .submitMilestoneEvidence(1n, 0n, "cid")
    ).wait();

    await expect(
      escrow.connect(client).cancelAndRefund(1n)
    ).to.be.revertedWithCustomError(
      escrow, "CancellationNotAllowed"
    );
  });

  it("Should reject cancellation after payment", async function () {
    const { escrow, client, freelancer } =
      await deployAgreement();

    await (
      await escrow.connect(freelancer)
        .submitMilestoneEvidence(1n, 0n, "cid")
    ).wait();

    await (
      await escrow.connect(client)
        .approveMilestone(1n, 0n)
    ).wait();

    await expect(
      escrow.connect(client).cancelAndRefund(1n)
    ).to.be.revertedWithCustomError(
      escrow, "CancellationNotAllowed"
    );
  });

  it("Should reject cancellation during dispute", async function () {
    const { escrow, client, freelancer } =
      await deployAgreement();

    await (
      await escrow.connect(freelancer)
        .submitMilestoneEvidence(1n, 0n, "cid")
    ).wait();

    await (
      await escrow.connect(client)
        .raiseDispute(1n, 0n, "Work disputed")
    ).wait();

    await expect(
      escrow.connect(client).cancelAndRefund(1n)
    ).to.be.revertedWithCustomError(
      escrow, "CancellationNotAllowed"
    );
  });

  it("Should reject double cancellation", async function () {
    const { escrow, client } = await deployAgreement();

    await (
      await escrow.connect(client)
        .cancelAndRefund(1n)
    ).wait();

    await expect(
      escrow.connect(client).cancelAndRefund(1n)
    ).to.be.revertedWithCustomError(
      escrow, "CancellationNotAllowed"
    );
  });

  it("Should reject invalid Agreement IDs", async function () {
    const { escrow, client } = await deployAgreement();

    for (const id of [0n, 999n]) {
      await expect(
        escrow.connect(client).cancelAndRefund(id)
      ).to.be.revertedWithCustomError(
        escrow, "AgreementNotFound"
      ).withArgs(id);
    }
  });
});


describe("FreelanceEscrow - SC-07", function () {
  async function deployAgreement() {
    const [client, freelancer, arbiter] =
      await ethers.getSigners();

    const escrow = await ethers.deployContract(
      "FreelanceEscrow"
    );

    const amount1 = ethers.parseEther("0.5");
    const amount2 = ethers.parseEther("1.0");

    await (
      await escrow.connect(client).createAgreement(
        "Website Development",
        freelancer.address,
        arbiter.address,
        ["UI Design", "Implementation"],
        [amount1, amount2],
        { value: amount1 + amount2 }
      )
    ).wait();

    return {
      escrow, client, freelancer, arbiter,
      amount1, amount2
    };
  }

  it("Should return Agreement with all Milestones", async function () {
    const {
      escrow, client, freelancer, amount1, amount2
    } = await deployAgreement();

    const [agreement, milestones] =
      await escrow.getAgreement(1n);

    expect(agreement.id).to.equal(1n);
    expect(agreement.projectTitle).to.equal(
      "Website Development"
    );
    expect(agreement.client).to.equal(client.address);
    expect(agreement.freelancer).to.equal(
      freelancer.address
    );
    expect(agreement.totalDeposited).to.equal(
      amount1 + amount2
    );
    expect(agreement.state).to.equal(0n);

    expect(milestones.length).to.equal(2);
    expect(milestones[0].title).to.equal("UI Design");
    expect(milestones[0].amount).to.equal(amount1);
    expect(milestones[0].state).to.equal(0n);
    expect(milestones[1].amount).to.equal(amount2);
  });

  it("Should return updated Milestone evidence and state", async function () {
    const { escrow, freelancer } =
      await deployAgreement();

    await (
      await escrow.connect(freelancer)
        .submitMilestoneEvidence(1n, 0n, "test-cid-123")
    ).wait();

    const [, milestones] = await escrow.getAgreement(1n);

    expect(milestones[0].evidenceCID).to.equal(
      "test-cid-123"
    );
    expect(milestones[0].state).to.equal(1n);
    expect(milestones[1].state).to.equal(0n);
  });

  it("Should reject invalid Agreement IDs", async function () {
    const { escrow } = await deployAgreement();

    for (const id of [0n, 999n]) {
      await expect(
        escrow.getAgreement(id)
      ).to.be.revertedWithCustomError(
        escrow, "AgreementNotFound"
      ).withArgs(id);
    }
  });

  it("Should return empty array when no Agreement exists", async function () {
    const escrow = await ethers.deployContract(
      "FreelanceEscrow"
    );

    const agreements = await escrow.getAllAgreements();

    expect(agreements.length).to.equal(0);
  });

  it("Should return all Agreements including CANCELLED", async function () {
    const {
      escrow, client, freelancer, arbiter, amount1
    } = await deployAgreement();

    // Cancel Agreement 1
    await (
      await escrow.connect(client).cancelAndRefund(1n)
    ).wait();

    // Create Agreement 2
    await (
      await escrow.connect(client).createAgreement(
        "Second Project",
        freelancer.address,
        arbiter.address,
        ["Milestone A"],
        [amount1],
        { value: amount1 }
      )
    ).wait();

    const results = await escrow.getAllAgreements();

    expect(results.length).to.equal(2);

    // Agreement 1 - CANCELLED
    expect(results[0].agreement.id).to.equal(1n);
    expect(results[0].agreement.state).to.equal(3n);
    expect(results[0].milestones.length).to.equal(2);

    // Agreement 2 - ACTIVE
    expect(results[1].agreement.id).to.equal(2n);
    expect(results[1].agreement.state).to.equal(0n);
    expect(results[1].milestones.length).to.equal(1);
    expect(results[1].milestones[0].amount).to.equal(
      amount1
    );
  });
});
