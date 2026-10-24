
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
