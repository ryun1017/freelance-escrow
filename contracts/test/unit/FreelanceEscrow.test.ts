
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
