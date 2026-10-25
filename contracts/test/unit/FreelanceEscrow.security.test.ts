
import { expect } from "chai";
import hre from "hardhat";

const { ethers } = await hre.network.create();

describe("FreelanceEscrow - Extended Unit Tests", function () {

  async function setup() {
    const [client, freelancer, arbiter] =
      await ethers.getSigners();

    const escrow = await ethers.deployContract(
      "FreelanceEscrow"
    );

    const receiver = await ethers.deployContract(
      "RejectingReceiver"
    );

    const amount = ethers.parseEther("1");

    return {
      escrow,
      receiver,
      client,
      freelancer,
      arbiter,
      amount
    };
  }

  it("Should reject zero addresses and duplicate roles", async function () {
    const { escrow, client, freelancer, arbiter } =
      await setup();

    await expect(
      escrow.connect(client).createAgreement(
        "Project",
        ethers.ZeroAddress,
        arbiter.address,
        ["Task"],
        [1n],
        { value: 1n }
      )
    ).to.be.revertedWithCustomError(
      escrow, "InvalidAddress"
    );

    await expect(
      escrow.connect(client).createAgreement(
        "Project",
        freelancer.address,
        ethers.ZeroAddress,
        ["Task"],
        [1n],
        { value: 1n }
      )
    ).to.be.revertedWithCustomError(
      escrow, "InvalidAddress"
    );

    await expect(
      escrow.connect(client).createAgreement(
        "Project",
        client.address,
        arbiter.address,
        ["Task"],
        [1n],
        { value: 1n }
      )
    ).to.be.revertedWithCustomError(
      escrow, "DuplicateRoles"
    );

    await expect(
      escrow.connect(client).createAgreement(
        "Project",
        freelancer.address,
        freelancer.address,
        ["Task"],
        [1n],
        { value: 1n }
      )
    ).to.be.revertedWithCustomError(
      escrow, "DuplicateRoles"
    );

    expect(await escrow.agreementCount()).to.equal(0n);
  });

  it("Should reject invalid milestone arrays", async function () {
    const { escrow, client, freelancer, arbiter } =
      await setup();

    for (const [titles, amounts] of [
      [[], []],
      [["Task"], []],
      [Array(21).fill("Task"), Array(21).fill(1n)]
    ] as [string[], bigint[]][]) {
      await expect(
        escrow.connect(client).createAgreement(
          "Project",
          freelancer.address,
          arbiter.address,
          titles,
          amounts,
          { value: 0n }
        )
      ).to.be.revertedWithCustomError(
        escrow, "InvalidMilestoneCount"
      );
    }
  });

  it("Should reject zero amount and excess ETH", async function () {
    const { escrow, client, freelancer, arbiter } =
      await setup();

    await expect(
      escrow.connect(client).createAgreement(
        "Project",
        freelancer.address,
        arbiter.address,
        ["Task"],
        [0n],
        { value: 0n }
      )
    ).to.be.revertedWithCustomError(
      escrow, "InvalidMilestoneAmount"
    ).withArgs(0n);

    await expect(
      escrow.connect(client).createAgreement(
        "Project",
        freelancer.address,
        arbiter.address,
        ["Task"],
        [1n],
        { value: 2n }
      )
    ).to.be.revertedWithCustomError(
      escrow, "DepositMismatch"
    ).withArgs(1n, 2n);
  });

  it("Should enforce UTF-8 byte limits", async function () {
    const { escrow, client, freelancer, arbiter } =
      await setup();

    // 61 * 2 = 122 bytes, exceeds 120
    await expect(
      escrow.connect(client).createAgreement(
        "á".repeat(61),
        freelancer.address,
        arbiter.address,
        ["Task"],
        [1n],
        { value: 1n }
      )
    ).to.be.revertedWithCustomError(
      escrow, "TextTooLong"
    );

    // 51 * 2 = 102 bytes, exceeds 100
    await expect(
      escrow.connect(client).createAgreement(
        "Project",
        freelancer.address,
        arbiter.address,
        ["đ".repeat(51)],
        [1n],
        { value: 1n }
      )
    ).to.be.revertedWithCustomError(
      escrow, "TextTooLong"
    );
  });

  it("Should support maximum 20 milestones", async function () {
    const { escrow, client, freelancer, arbiter } =
      await setup();

    const titles = Array.from(
      { length: 20 },
      (_, i) => `Task ${i + 1}`
    );

    const amounts = Array(20).fill(1n);

    await (
      await escrow.connect(client).createAgreement(
        "á".repeat(60),
        freelancer.address,
        arbiter.address,
        titles,
        amounts,
        { value: 20n }
      )
    ).wait();

    const [agreement, milestones] =
      await escrow.getAgreement(1n);

    expect(agreement.totalDeposited).to.equal(20n);
    expect(milestones.length).to.equal(20);
  });

  it("Should emit creation and deposit events", async function () {
    const { escrow, client, freelancer, arbiter, amount } =
      await setup();

    const tx = await escrow.connect(client).createAgreement(
      "Event Test",
      freelancer.address,
      arbiter.address,
      ["Task"],
      [amount],
      { value: amount }
    );

    await expect(tx)
      .to.emit(escrow, "EscrowCreated")
      .withArgs(
        1n, client.address, freelancer.address,
        arbiter.address, amount
      );

    await expect(tx)
      .to.emit(escrow, "Deposited")
      .withArgs(1n, client.address, amount);
  });

  it("Should rollback failed payment to Freelancer", async function () {
    const {
      escrow, receiver, client, arbiter, amount
    } = await setup();

    const escrowAddress = await escrow.getAddress();
    const receiverAddress = await receiver.getAddress();

    await (
      await escrow.connect(client).createAgreement(
        "Payment Failure Test",
        receiverAddress,
        arbiter.address,
        ["Task"],
        [amount],
        { value: amount }
      )
    ).wait();

    await (
      await receiver.submitAsFreelancer(
        escrowAddress, 1n, 0n, "test-cid"
      )
    ).wait();

    await expect(
      escrow.connect(client).approveMilestone(1n, 0n)
    ).to.be.revertedWithCustomError(
      escrow, "TransferFailed"
    );

    const [agreement, milestones] =
      await escrow.getAgreement(1n);

    expect(agreement.totalReleased).to.equal(0n);
    expect(agreement.state).to.equal(0n);
    expect(milestones[0].state).to.equal(1n);

    expect(
      await ethers.provider.getBalance(escrowAddress)
    ).to.equal(amount);
  });

  it("Should rollback failed cancellation refund", async function () {
    const {
      escrow, receiver, freelancer, arbiter, amount
    } = await setup();

    const escrowAddress = await escrow.getAddress();

    await (
      await receiver.createAsClient(
        escrowAddress,
        "Refund Failure Test",
        freelancer.address,
        arbiter.address,
        ["Task"],
        [amount],
        { value: amount }
      )
    ).wait();

    await expect(
      receiver.cancelAsClient(escrowAddress, 1n)
    ).to.be.revertedWithCustomError(
      escrow, "TransferFailed"
    );

    const agreement = await escrow.agreements(1n);

    expect(agreement.state).to.equal(0n);
    expect(agreement.totalRefunded).to.equal(0n);

    expect(
      await ethers.provider.getBalance(escrowAddress)
    ).to.equal(amount);
  });

  it("Should rollback failed dispute resolution payment", async function () {
    const {
      escrow, receiver, client, arbiter, amount
    } = await setup();

    const escrowAddress = await escrow.getAddress();
    const receiverAddress = await receiver.getAddress();

    await (
      await escrow.connect(client).createAgreement(
        "Dispute Failure Test",
        receiverAddress,
        arbiter.address,
        ["Task"],
        [amount],
        { value: amount }
      )
    ).wait();

    await (
      await receiver.submitAsFreelancer(
        escrowAddress, 1n, 0n, "test-cid"
      )
    ).wait();

    await (
      await escrow.connect(client).raiseDispute(
        1n, 0n, "Disputed work"
      )
    ).wait();

    await expect(
      escrow.connect(arbiter).resolveDispute(
        1n, 0n, true
      )
    ).to.be.revertedWithCustomError(
      escrow, "TransferFailed"
    );

    const [agreement, milestones] =
      await escrow.getAgreement(1n);

    expect(agreement.state).to.equal(1n);
    expect(agreement.activeDisputeCount).to.equal(1n);
    expect(agreement.totalReleased).to.equal(0n);
    expect(agreement.totalRefunded).to.equal(0n);
    expect(milestones[0].state).to.equal(3n);

    expect(
      await ethers.provider.getBalance(escrowAddress)
    ).to.equal(amount);
  });

});
